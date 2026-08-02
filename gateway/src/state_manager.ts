export type AvatarState = 'IDLE' | 'GREETING' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'PRESENTING' | 'INTERRUPTED';

export interface LogEntry {
  id: string;
  timestamp: string;
  speaker: 'user' | 'avatar' | 'system';
  text: string;
  state?: AvatarState;
}

export class StateManager {
  private currentState: AvatarState = 'IDLE';
  private logs: LogEntry[] = [];
  private currentDisplayedMedia: string | null = null;
  private listeners: ((state: AvatarState, lastLog?: LogEntry) => void)[] = [];

  public getState(): AvatarState {
    return this.currentState;
  }

  public setState(state: AvatarState) {
    if (this.currentState !== state) {
      this.currentState = state;
      console.log(`[Avatar State Change] -> ${state}`);
      this.notify();
    }
  }

  public addLog(speaker: 'user' | 'avatar' | 'system', text: string): LogEntry {
    const entry: LogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: new Date().toLocaleTimeString('ja-JP'),
      speaker,
      text,
      state: this.currentState
    };
    this.logs.push(entry);
    if (this.logs.length > 200) {
      this.logs.shift();
    }
    this.notify(entry);
    return entry;
  }

  public getLogs(): LogEntry[] {
    return this.logs;
  }

  public setMedia(url: string | null) {
    this.currentDisplayedMedia = url;
  }

  public getMedia(): string | null {
    return this.currentDisplayedMedia;
  }

  public subscribe(fn: (state: AvatarState, lastLog?: LogEntry) => void) {
    this.listeners.push(fn);
  }

  private notify(lastLog?: LogEntry) {
    for (const fn of this.listeners) {
      fn(this.currentState, lastLog);
    }
  }
}
