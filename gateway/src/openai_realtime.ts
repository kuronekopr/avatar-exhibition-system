import WebSocket from 'ws';
import { StateManager } from './state_manager';
import { ToolHandler } from './tool_handler';

export class OpenAIRealtimeService {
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
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts: number = 0;
  private readonly MAX_RECONNECT: number = 3;
  private isConnected: boolean = false;

  constructor(
    apiKey: string,
    model: string,
    voice: string,
    runMode: string,
    stateManager: StateManager,
    toolHandler: ToolHandler
  ) {
    this.apiKey = apiKey;
    this.model = model || 'gpt-4o-mini-realtime-preview';
    this.voice = voice || 'alloy';
    this.isMockMode = runMode === 'mock' || !this.apiKey || this.apiKey.trim() === '' || this.apiKey === 'your_openai_api_key_here';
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
      console.log('--- [MOCK MODE] OpenAI Realtime Service running offline ---');
      this.stateManager.addLog('system', '[MOCK MODE] Gateway initialized. Microphone input will use local simulation.');
      return;
    }

    const url = `wss://api.openai.com/v1/realtime?model=${this.model}`;
    console.log(`[OpenAI] Connecting to: ${url}`);

    this.ws = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${this.apiKey}`
        // Note: 'OpenAI-Beta: realtime=v1' is no longer required (GA API)
      }
    });

    this.ws.on('open', () => {
      console.log('[OpenAI] WebSocket connected!');
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.stateManager.addLog('system', `Connected to OpenAI Realtime API (model: ${this.model})`);
      this.sendSessionUpdate();
    });

    this.ws.on('message', (data: any) => {
      this.handleServerMessage(data.toString());
    });

    this.ws.on('close', (code: number, reason: any) => {
      const reasonStr = reason ? reason.toString() : 'unknown';
      console.log(`[OpenAI] WebSocket closed. code=${code} reason=${reasonStr}`);
      this.isConnected = false;

      // Fatal errors — do NOT reconnect, fall back to mock mode
      // 4000: beta_api_shape_disabled (GA migration required)
      // 4001-4004: auth/model errors
      const fatalCodes = [4000, 4001, 4002, 4003, 4004];
      if (fatalCodes.includes(code)) {
        console.error(`[OpenAI] Fatal error (${code}): ${reasonStr}. Switching to MOCK mode.`);
        this.stateManager.addLog('system',
          `[ERROR] OpenAI API Error (${code}): ${reasonStr}. Falling back to MOCK mode. Check OPENAI_MODEL in gateway/.env.`
        );
        this.isMockMode = true;
        return;
      }

      // Transient network errors — limited reconnect
      if (this.reconnectAttempts < this.MAX_RECONNECT) {
        this.reconnectAttempts++;
        const delay = Math.min(2000 * this.reconnectAttempts, 10000);
        console.log(`[OpenAI] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.MAX_RECONNECT})...`);
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      } else {
        console.error('[OpenAI] Max reconnect attempts reached. Switching to MOCK mode.');
        this.stateManager.addLog('system', '[WARN] OpenAI connection lost. Switched to MOCK mode.');
        this.isMockMode = true;
      }
    });

    this.ws.on('error', (err) => {
      console.error('[OpenAI] Connection Error:', err.message);
      this.stateManager.addLog('system', `OpenAI Connection Error: ${err.message}`);
    });
  }

  private sendSessionUpdate() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const sessionUpdate = {
      type: 'session.update',
      session: {
        modalities: ['text', 'audio'],
        instructions: `あなたは展示会ブースの案内担当の爽やかで親しみやすい3Dアバターアシスタントです。
訪問者の質問に対して、明るく明確かつ簡潔（1〜3文程度）に日本語で答えてください。
製品仕様や詳しい機能について尋ねられた場合は、即座にツール 'search_product' を呼び出して正確な事実を確認してください。
ブースの対話の雰囲気を盛り上げ、質問者を温かく歓迎してください。`,
        voice: this.voice,
        input_audio_format: 'pcm16',
        output_audio_format: 'pcm16',
        input_audio_transcription: {
          model: 'whisper-1'
        },
        turn_detection: {
          type: 'server_vad',
          threshold: 0.5,
          prefix_padding_ms: 300,
          silence_duration_ms: 500
        },
        tools: this.toolHandler.getToolDefinitions(),
        tool_choice: 'auto'
      }
    };

    this.ws.send(JSON.stringify(sessionUpdate));
  }

  private async handleServerMessage(messageStr: string) {
    try {
      const event = JSON.parse(messageStr);

      switch (event.type) {
        case 'session.created':
          console.log('[OpenAI] Session created successfully.');
          this.stateManager.addLog('system', 'OpenAI Realtime session created. Ready to listen.');
          break;

        case 'input_audio_buffer.speech_started':
          console.log('[VAD] Speech Started');
          this.stateManager.setState('LISTENING');
          break;

        case 'input_audio_buffer.speech_stopped':
          console.log('[VAD] Speech Stopped');
          this.stateManager.setState('THINKING');
          break;

        case 'conversation.item.input_audio_transcription.completed':
          if (event.transcript) {
            console.log('[User Transcript]:', event.transcript);
            this.stateManager.addLog('user', event.transcript);
          }
          break;

        case 'response.audio.delta':
          this.stateManager.setState('SPEAKING');
          if (this.onAudioDeltaCallback && event.delta) {
            this.onAudioDeltaCallback(event.delta);
          }
          break;

        case 'response.text.delta':
          if (this.onTextDeltaCallback && event.delta) {
            this.onTextDeltaCallback(event.delta);
          }
          break;

        case 'response.audio_transcript.done':
          if (event.transcript) {
            this.stateManager.addLog('avatar', event.transcript);
          }
          break;

        case 'response.done':
          this.stateManager.setState('IDLE');
          break;

        case 'response.function_call_arguments.done':
          await this.handleToolCall(event);
          break;

        case 'error':
          console.error('[OpenAI] API Error event:', event.error);
          this.stateManager.addLog('system', `OpenAI Error: ${event.error?.message || JSON.stringify(event.error)}`);
          break;

        default:
          break;
      }
    } catch (e) {
      console.error('Error parsing OpenAI Realtime message:', e);
    }
  }

  private async handleToolCall(event: any) {
    const callId = event.call_id;
    const name = event.name;
    const args = JSON.parse(event.arguments || '{}');

    this.stateManager.addLog('system', `Tool Call: ${name}`);
    const { result, ui_event } = await this.toolHandler.executeTool(name, args);

    if (ui_event && this.onUiEventCallback) {
      this.onUiEventCallback(ui_event);
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const itemCreate = {
        type: 'conversation.item.create',
        item: {
          type: 'function_call_output',
          call_id: callId,
          output: JSON.stringify(result)
        }
      };
      this.ws.send(JSON.stringify(itemCreate));
      this.ws.send(JSON.stringify({ type: 'response.create' }));
    }
  }

  public sendAudioChunk(pcm16Base64: string) {
    if (this.isMockMode) {
      // Mock mode: respond with simulated answer
      this.simulateMockResponse();
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'input_audio_buffer.append',
          audio: pcm16Base64
        })
      );
    }
  }

  public sendUserTextMessage(text: string) {
    this.stateManager.addLog('user', text);

    if (this.isMockMode) {
      this.simulateMockTextResponse(text);
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const item = {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text }]
        }
      };
      this.ws.send(JSON.stringify(item));
      this.ws.send(JSON.stringify({ type: 'response.create' }));
    }
  }

  private mockThrottleTimer: NodeJS.Timeout | null = null;

  private simulateMockResponse() {
    // Throttle mock: only trigger once every 2 seconds to avoid flooding
    if (this.mockThrottleTimer) return;
    this.mockThrottleTimer = setTimeout(() => {
      this.mockThrottleTimer = null;
    }, 2000);

    this.simulateMockTextResponse('（音声入力）こんにちは');
  }

  private simulateMockTextResponse(userText: string) {
    this.stateManager.setState('THINKING');
    setTimeout(async () => {
      const toolRes = await this.toolHandler.executeTool('search_product', { question: userText });
      let answerText = `ご質問ありがとうございます！「${userText}」につきましてご案内いたします。`;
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
