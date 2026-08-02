import dotenv from 'dotenv';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { DBService } from './db_service';
import { ToolHandler } from './tool_handler';
import { StateManager } from './state_manager';
import { GeminiLiveService } from './gemini_live';

dotenv.config();

const PORT = parseInt(process.env.PORT || '8080', 10);
const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-live-2.5-flash-native-audio';
const VOICE = process.env.VOICE || 'Aoede';
const RUN_MODE = process.env.RUN_MODE || 'realtime';

// Initialize core services
const dbService = new DBService();
const toolHandler = new ToolHandler(dbService);
const stateManager = new StateManager();
const geminiService = new GeminiLiveService(
  GOOGLE_API_KEY,
  GEMINI_MODEL,
  VOICE,
  RUN_MODE,
  stateManager,
  toolHandler
);

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', run_mode: RUN_MODE, model: GEMINI_MODEL, state: stateManager.getState() }));
    return;
  }

  // Serve the avatar viewer HTML at /app or /
  if (req.url === '/app' || req.url === '/' || req.url === '/index.html') {
    const htmlPath = path.join(__dirname, '../../unity-avatar-bridge/index.html');
    if (fs.existsSync(htmlPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(htmlPath));
      return;
    }
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });
const connectedClients: Set<WebSocket> = new Set();

function broadcast(data: any) {
  const payload = JSON.stringify(data);
  for (const client of connectedClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

// --- Gemini Live callbacks ---
geminiService.setCallbacks({
  onAudioDelta: (audioBase64: string) => {
    broadcast({ type: 'AUDIO_DELTA', audio: audioBase64 });
  },
  onTextDelta: (text: string) => {
    broadcast({ type: 'TEXT_DELTA', text });
  },
  onUiEvent: (event: any) => {
    if (event.type === 'SHOW_MEDIA') {
      stateManager.setMedia(event.mediaUrl);
    }
    broadcast({ type: 'UI_EVENT', event });
  }
});

// --- State & Log broadcast (separated to avoid duplicate log entries) ---
stateManager.subscribe((state, lastLog) => {
  if (lastLog) {
    // addLog() triggered: send log entry separately
    broadcast({ type: 'LOG_ENTRY', log: lastLog });
  } else {
    // setState() triggered: send state change only (no log)
    broadcast({
      type: 'STATE_CHANGE',
      state,
      mediaUrl: stateManager.getMedia()
    });
  }
});


// --- WebSocket Hub ---
wss.on('connection', (ws: WebSocket) => {
  console.log('[WS Hub] Client connected.');
  connectedClients.add(ws);

  // Send initial state snapshot
  ws.send(JSON.stringify({
    type: 'INIT_STATE',
    state: stateManager.getState(),
    logs: stateManager.getLogs(),
    mediaUrl: stateManager.getMedia(),
    products: dbService.getAllProducts(),
    faqs: dbService.getAllFAQs(),
    runMode: RUN_MODE,
    model: GEMINI_MODEL
  }));

  ws.on('message', (message: any) => {
    try {
      const data = JSON.parse(message.toString());

      switch (data.type) {
        // --- Audio streaming from avatar/browser microphone ---
        case 'AUDIO_INPUT':
          if (data.pcm16Base64) {
            geminiService.sendAudioChunk(data.pcm16Base64);
          }
          break;

        // --- Text input from Operator Console ---
        case 'TEXT_INPUT':
          if (data.text) {
            geminiService.sendUserTextMessage(data.text);
          }
          break;

        // --- Manual state change from Operator Console ---
        case 'MANUAL_STATE_CHANGE':
          if (data.state) {
            stateManager.setState(data.state);
          }
          break;

        // --- Staff intervention (manual text broadcast) ---
        case 'TRIGGER_INTERVENTION':
          stateManager.setState('INTERRUPTED');
          stateManager.addLog('system', `Operator Intervention: ${data.message || 'Interrupted by staff'}`);
          if (data.message) {
            broadcast({ type: 'TEXT_DELTA', text: data.message });
          }
          break;

        // --- Media show trigger ---
        case 'TRIGGER_MEDIA':
          stateManager.setMedia(data.mediaUrl);
          broadcast({
            type: 'UI_EVENT',
            event: {
              type: 'SHOW_MEDIA',
              productId: data.productId,
              mediaUrl: data.mediaUrl
            }
          });
          break;

        default:
          console.warn('[WS Hub] Unknown message type:', data.type);
          break;
      }
    } catch (e) {
      console.error('[WS Hub] Error handling client message:', e);
    }
  });

  ws.on('close', () => {
    console.log('[WS Hub] Client disconnected.');
    connectedClients.delete(ws);
  });
});

// --- Connect to Gemini Live API ---
geminiService.connect();

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`  Local Realtime Gateway (Gemini Live) on port ${PORT}`);
  console.log(`  Model: ${GEMINI_MODEL}`);
  console.log(`  Mode:  ${RUN_MODE}`);
  console.log(`  Avatar Viewer: http://localhost:${PORT}/app`);
  console.log(`  Health Check:  http://localhost:${PORT}/health`);
  console.log(`  WebSocket:     ws://localhost:${PORT}`);
  console.log(`=======================================================`);
});
