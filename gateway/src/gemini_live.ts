import WebSocket from 'ws';
import { StateManager } from './state_manager';
import { ToolHandler } from './tool_handler';

/**
 * Google Gemini Live API (BidiGenerateContent) WebSocket Service
 * 
 * Protocol: wss://generativelanguage.googleapis.com/ws/
 *   google.ai.generativelanguage.v1beta.GenerativeService
 *   .BidiGenerateContent?key=API_KEY
 *
 * Audio Input:  PCM16 / 16kHz / Little-endian / Mono / Base64
 * Audio Output: PCM16 / 24kHz / Little-endian / Mono / Base64
 */
export class GeminiLiveService {
  private ws: WebSocket | null = null;
  private apiKey: string;
  private model: string;
  private voice: string;
  private isMockMode: boolean;
  private stateManager: StateManager;
  private toolHandler: ToolHandler;
  private onAudioDeltaCallback?: (audioBase64: string) => void;
  private onTextDeltaCallback?: (text: string) => void;
  private onUiEventCallback?: (event: any) => void;
  private reconnectAttempts: number = 0;
  private readonly MAX_RECONNECT: number = 3;
  private mockThrottleTimer: NodeJS.Timeout | null = null;
  private currentTextBuffer: string = '';

  private static readonly WS_ENDPOINT =
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

  // Fatal close codes — do not reconnect
  private static readonly FATAL_CODES = [4000, 4001, 4003, 4004, 4005, 1008];

  constructor(
    apiKey: string,
    model: string,
    voice: string,
    runMode: string,
    stateManager: StateManager,
    toolHandler: ToolHandler
  ) {
    this.apiKey = apiKey;
    this.model = model || 'gemini-live-2.5-flash-native-audio';
    this.voice = voice || 'Aoede';
    this.isMockMode =
      runMode === 'mock' ||
      !this.apiKey ||
      this.apiKey.trim() === '' ||
      this.apiKey === 'your_google_api_key_here';
    this.stateManager = stateManager;
    this.toolHandler = toolHandler;
  }

  public setCallbacks(options: {
    onAudioDelta?: (audioBase64: string) => void;
    onTextDelta?: (text: string) => void;
    onUiEvent?: (event: any) => void;
  }) {
    this.onAudioDeltaCallback = options.onAudioDelta;
    this.onTextDeltaCallback = options.onTextDelta;
    this.onUiEventCallback = options.onUiEvent;
  }

  public connect() {
    if (this.isMockMode) {
      console.log('--- [MOCK MODE] Gemini Live Service running offline ---');
      this.stateManager.addLog('system', '[MOCK MODE] Gateway initialized. Speaking into mic or sending text will use local simulation.');
      return;
    }

    const modelPath = this.model.startsWith('models/')
      ? this.model
      : `models/${this.model}`;

    const url = `${GeminiLiveService.WS_ENDPOINT}?key=${this.apiKey}`;
    console.log(`[Gemini] Connecting to Gemini Live API (model: ${modelPath})`);

    this.ws = new WebSocket(url);

    this.ws.on('open', () => {
      console.log('[Gemini] WebSocket connected! Sending setup...');
      this.sendSetup(modelPath);
    });

    this.ws.on('message', (data: any) => {
      this.handleServerMessage(data.toString());
    });

    this.ws.on('close', (code: number, reason: any) => {
      const reasonStr = reason ? reason.toString() : 'unknown';
      console.log(`[Gemini] WebSocket closed. code=${code} reason=${reasonStr}`);

      if (GeminiLiveService.FATAL_CODES.includes(code)) {
        console.error(`[Gemini] Fatal error (${code}): ${reasonStr}. Switching to MOCK mode.`);
        this.stateManager.addLog('system',
          `[ERROR] Gemini API Fatal Error (${code}): ${reasonStr}. Switched to MOCK mode. Check GOOGLE_API_KEY in gateway/.env.`
        );
        this.isMockMode = true;
        return;
      }

      if (this.reconnectAttempts < this.MAX_RECONNECT) {
        this.reconnectAttempts++;
        const delay = Math.min(2000 * this.reconnectAttempts, 10000);
        console.log(`[Gemini] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.MAX_RECONNECT})...`);
        setTimeout(() => this.connect(), delay);
      } else {
        console.error('[Gemini] Max reconnect attempts reached. Switching to MOCK mode.');
        this.stateManager.addLog('system', '[WARN] Gemini connection failed. Switched to MOCK mode.');
        this.isMockMode = true;
      }
    });

    this.ws.on('error', (err) => {
      console.error('[Gemini] WebSocket Error:', err.message);
      this.stateManager.addLog('system', `Gemini Connection Error: ${err.message}`);
    });
  }

  private sendSetup(modelPath: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const toolDefs = this.toolHandler.getToolDefinitions();
    const functionDeclarations = toolDefs.map((t: any) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters
    }));

    const setupMsg = {
      setup: {
        model: modelPath,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: this.voice
              }
            }
          }
        },
        systemInstruction: {
          parts: [{
            text: `必ず日本語のみで回答してください。英語は使用禁止です。
あなたは展示会ブースの案内担当の爽やかで親しみやすい3Dアバターアシスタントです。
回答は必ず短く（2〜3文以内）、明るく明確な日本語で話してください。
製品仕様を聞かれた場合は search_product ツールで確認してから答えてください。
訪問者を温かく歓迎し、ブースの雰囲気を盛り上げてください。
長い説明や英語での回答は絶対に行わないでください。`
          }]
        },
        tools: functionDeclarations.length > 0
          ? [{ functionDeclarations }]
          : undefined
      }
    };

    this.ws.send(JSON.stringify(setupMsg));
    console.log('[Gemini] Setup message sent.');
  }

  private async handleServerMessage(rawData: string) {
    try {
      const msg = JSON.parse(rawData);

      // Session ready
      if (msg.setupComplete !== undefined) {
        console.log('[Gemini] Session setup complete. Ready to listen!');
        this.reconnectAttempts = 0;
        this.stateManager.addLog('system', 'Gemini Live session ready. Microphone active.');
        return;
      }

      // Server audio/text content
      if (msg.serverContent) {
        const sc = msg.serverContent;

        // Interruption: user started speaking while avatar was talking
        if (sc.interrupted) {
          console.log('[Gemini] Interrupted by user speech.');
          this.stateManager.setState('INTERRUPTED');
          this.currentTextBuffer = '';
          return;
        }

        // Model turn: audio/text chunks
        if (sc.modelTurn?.parts) {
          this.stateManager.setState('SPEAKING');

          for (const part of sc.modelTurn.parts) {
            // Audio chunk (PCM16 24kHz Base64)
            if (part.inlineData?.mimeType?.startsWith('audio/pcm')) {
              if (this.onAudioDeltaCallback && part.inlineData.data) {
                this.onAudioDeltaCallback(part.inlineData.data);
              }
            }

            // Text transcript
            if (part.text) {
              this.currentTextBuffer += part.text;
              if (this.onTextDeltaCallback) {
                this.onTextDeltaCallback(this.currentTextBuffer);
              }
            }
          }
        }

        // Turn complete
        if (sc.turnComplete) {
          console.log('[Gemini] Turn complete.');
          if (this.currentTextBuffer) {
            this.stateManager.addLog('avatar', this.currentTextBuffer);
            this.currentTextBuffer = '';
          }
          this.stateManager.setState('IDLE');
        }

        return;
      }

      // Input transcript (user speech)
      if (msg.inputTranscript?.text) {
        const userText = msg.inputTranscript.text;
        console.log('[Gemini] User transcript:', userText);
        this.stateManager.setState('THINKING');
        this.stateManager.addLog('user', userText);
        return;
      }

      // Tool / Function Call — deduplicate & batch all responses in one message
      if (msg.toolCall?.functionCalls) {
        const calls: Array<{ id: string; name: string; args: any }> = msg.toolCall.functionCalls;
        const seen = new Set<string>();
        const functionResponses: Array<{ id: string; name: string; response: any }> = [];

        for (const fc of calls) {
          const key = fc.id ?? fc.name; // deduplicate by id or name
          if (seen.has(key)) {
            console.warn(`[Gemini] Duplicate function call skipped: ${fc.name} (${key})`);
            continue;
          }
          seen.add(key);

          const { id, name, args } = fc;
          console.log(`[Gemini] Function Call: ${name}`, args);
          this.stateManager.addLog('system', `Tool Call: ${name}`);

          const { result, ui_event } = await this.toolHandler.executeTool(name, args);
          if (ui_event && this.onUiEventCallback) {
            this.onUiEventCallback(ui_event);
          }
          functionResponses.push({ id, name, response: result });
        }

        // Send ALL responses in ONE toolResponse message (Gemini Live API spec)
        if (this.ws && this.ws.readyState === WebSocket.OPEN && functionResponses.length > 0) {
          this.ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
        }
        return;
      }

      // Error event
      if (msg.error) {
        console.error('[Gemini] API Error:', JSON.stringify(msg.error, null, 2));
        this.stateManager.addLog('system', `Gemini Error: ${msg.error.message || JSON.stringify(msg.error)}`);
      }

    } catch (e) {
      console.error('[Gemini] Error parsing message:', e);
    }
  }

  private async handleFunctionCall(fc: { id: string; name: string; args: any }) {
    const { id, name, args } = fc;
    console.log(`[Gemini] Function Call: ${name}`, args);
    this.stateManager.addLog('system', `Tool Call: ${name}`);

    const { result, ui_event } = await this.toolHandler.executeTool(name, args);

    if (ui_event && this.onUiEventCallback) {
      this.onUiEventCallback(ui_event);
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const toolResponse = {
        toolResponse: {
          functionResponses: [{
            id,
            name,
            response: result
          }]
        }
      };
      this.ws.send(JSON.stringify(toolResponse));
    }
  }

  /**
   * Send raw PCM16 16kHz audio chunk (Base64 encoded) from microphone
   */
  public sendAudioChunk(pcm16Base64: string) {
    if (this.isMockMode) {
      this.simulateMockResponse();
      return;
    }

    // Echo guard: don't send mic audio while avatar is SPEAKING or THINKING
    const state = this.stateManager.getState();
    if (state === 'SPEAKING' || state === 'THINKING') return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const msg = {
        realtimeInput: {
          mediaChunks: [{
            mimeType: 'audio/pcm;rate=16000',
            data: pcm16Base64
          }]
        }
      };
      this.ws.send(JSON.stringify(msg));
    }
  }

  /**
   * Send text message (from Operator Console or testing)
   */
  public sendUserTextMessage(text: string) {
    this.stateManager.addLog('user', text);

    if (this.isMockMode) {
      this.simulateMockTextResponse(text);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.stateManager.setState('THINKING');
      const msg = {
        clientContent: {
          turns: [{
            role: 'user',
            parts: [{ text }]
          }],
          turnComplete: true
        }
      };
      this.ws.send(JSON.stringify(msg));
    }
  }

  private simulateMockResponse() {
    // Throttle: only trigger once per 2 seconds to avoid flooding
    if (this.mockThrottleTimer) return;
    this.mockThrottleTimer = setTimeout(() => {
      this.mockThrottleTimer = null;
      this.simulateMockTextResponse('（音声入力）こんにちは、製品について教えてください。');
    }, 2000);
  }

  private simulateMockTextResponse(userText: string) {
    this.stateManager.setState('THINKING');
    setTimeout(async () => {
      const toolRes = await this.toolHandler.executeTool('search_product', { question: userText });
      let answerText = `ご質問ありがとうございます！「${userText}」についてご案内いたします。`;
      if (toolRes.result?.facts?.length > 0) {
        answerText += ' ' + toolRes.result.facts.slice(0, 2).join(' ');
      } else {
        answerText += ' 当社ブースでは最新のAI画像検査ソリューション、スマートカメラ、ナレッジAIアシスタントのデモをご体験いただけます。';
      }

      if (toolRes.ui_event && this.onUiEventCallback) {
        this.onUiEventCallback(toolRes.ui_event);
      }

      this.stateManager.setState('SPEAKING');
      if (this.onTextDeltaCallback) {
        this.onTextDeltaCallback(answerText);
      }
      this.stateManager.addLog('avatar', answerText);

      setTimeout(() => {
        this.stateManager.setState('IDLE');
      }, 4000);
    }, 700);
  }
}
