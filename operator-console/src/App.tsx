import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, MessageSquare, Monitor, AlertTriangle, Play, Pause, 
  Send, Users, Database, ShieldAlert, Cpu, RefreshCw, Layers
} from 'lucide-react';

interface LogEntry {
  id: string;
  timestamp: string;
  speaker: 'user' | 'avatar' | 'system';
  text: string;
  state?: string;
}

interface Product {
  product_id: string;
  name: string;
  summary: string;
  category: string;
  media_url?: string;
}

export default function App() {
  const [wsConnected, setWsConnected] = useState(false);
  const [avatarState, setAvatarState] = useState('IDLE');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [currentMedia, setCurrentMedia] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [inputText, setInputText] = useState('');
  const [interventionMessage, setInterventionMessage] = useState('');
  const [runMode, setRunMode] = useState('realtime');
  
  const wsRef = useRef<WebSocket | null>(null);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    connectWebSocket();
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const connectWebSocket = () => {
    const ws = new WebSocket('ws://localhost:8080');
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      console.log('Operator Console connected to Gateway WS');
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        switch (data.type) {
          case 'INIT_STATE':
            setAvatarState(data.state || 'IDLE');
            setLogs(data.logs || []);
            setCurrentMedia(data.mediaUrl || null);
            setProducts(data.products || []);
            setRunMode(data.runMode || 'realtime');
            break;

          case 'STATE_CHANGE':
            setAvatarState(data.state);
            if (data.mediaUrl !== undefined) {
              setCurrentMedia(data.mediaUrl);
            }
            break;

          case 'LOG_ENTRY':
            if (data.log) {
              setLogs((prev) => [...prev, data.log]);
            }
            break;

          case 'UI_EVENT':
            if (data.event?.type === 'SHOW_MEDIA') {
              setCurrentMedia(data.event.mediaUrl);
            }
            break;

          default:
            break;
        }
      } catch (e) {
        console.error('Failed to parse WS message:', e);
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      setTimeout(connectWebSocket, 3000);
    };
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: 'TEXT_INPUT', text: inputText }));
    setInputText('');
  };

  const handleTriggerIntervention = () => {
    if (!wsRef.current) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'TRIGGER_INTERVENTION',
        message: interventionMessage || 'ブーススタッフが対応します。少々お待ちください。'
      })
    );
    setInterventionMessage('');
  };

  const handleSelectMedia = (productId: string, mediaUrl: string) => {
    if (!wsRef.current) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'TRIGGER_MEDIA',
        productId,
        mediaUrl
      })
    );
  };

  const getStateBadgeColor = (state: string) => {
    switch (state) {
      case 'SPEAKING': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 animate-pulse';
      case 'LISTENING': return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40 animate-pulse';
      case 'THINKING': return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
      case 'INTERRUPTED': return 'bg-rose-500/20 text-rose-400 border-rose-500/40';
      default: return 'bg-slate-800 text-slate-400 border-slate-700';
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Header */}
      <header className="bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-6 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-gradient-to-tr from-cyan-500 to-blue-600 rounded-lg text-white shadow-lg shadow-cyan-500/20">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-wide text-white flex items-center gap-2">
              3D Avatar Operator Console
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">MacBook Air M4 Control</span>
            </h1>
            <p className="text-xs text-slate-400">展示会リアルタイム会話・商品案内制御システム</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800">
            <div className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400 animate-ping' : 'bg-rose-500'}`} />
            <span className="font-mono text-slate-300">
              {wsConnected ? 'GATEWAY CONNECTED (localhost:8080)' : 'DISCONNECTED'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800">
            <span className="text-slate-500 font-mono">MODE:</span>
            <span className="text-cyan-400 font-semibold uppercase">{runMode}</span>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <main className="flex-1 grid grid-cols-12 gap-6 p-6 max-w-[1920px] mx-auto w-full">
        {/* Left Column: Avatar Status & Controls (4 cols) */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
          {/* Avatar Live Status Card */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-3xl" />
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              アバター状態モニター
            </h2>

            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="text-xs text-slate-500 mb-1">現在のステータス</div>
                <div className={`text-xl font-bold font-mono px-4 py-1.5 rounded-lg border inline-block ${getStateBadgeColor(avatarState)}`}>
                  {avatarState}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500 mb-1">フレームレート設定</div>
                <div className="text-sm font-mono text-slate-300">1080p @ 30 FPS</div>
              </div>
            </div>

            {/* Quick State Trigger Buttons */}
            <div className="grid grid-cols-3 gap-2">
              {['IDLE', 'GREETING', 'LISTENING', 'THINKING', 'SPEAKING', 'PRESENTING'].map((st) => (
                <button
                  key={st}
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'MANUAL_STATE_CHANGE', state: st }))}
                  className={`text-xs py-2 px-3 rounded-lg border font-mono transition ${
                    avatarState === st 
                      ? 'bg-cyan-600/30 border-cyan-500 text-cyan-300 font-bold'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Emergency Intervention Panel */}
          <div className="bg-slate-900/60 border border-rose-900/30 rounded-xl p-5 shadow-xl">
            <h2 className="text-xs font-semibold text-rose-400 uppercase tracking-wider mb-3 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              スタッフ手動割り込み・手動案内
            </h2>
            <p className="text-xs text-slate-400 mb-3">
              質問が複雑な場合や緊急時に、アバターの発言を中断しスタッフ呼び出しテキストを発話させます。
            </p>
            <div className="flex gap-2 mb-3">
              <input
                type="text"
                value={interventionMessage}
                onChange={(e) => setInterventionMessage(e.target.value)}
                placeholder="「担当者が詳しくご案内します」等"
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-500"
              />
              <button
                onClick={handleTriggerIntervention}
                className="bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-lg shadow-rose-600/20"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                割り込み
              </button>
            </div>
          </div>

          {/* Product & Media Manager */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 shadow-xl flex-1">
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Monitor className="w-4 h-4 text-cyan-400" />
              展示モニター表示・商品切替
            </h2>
            
            <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
              {products.map((p) => (
                <div 
                  key={p.product_id}
                  className={`p-3 rounded-lg border transition cursor-pointer flex items-center justify-between ${
                    currentMedia === p.media_url 
                      ? 'bg-cyan-950/40 border-cyan-500/60 text-white' 
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                  onClick={() => p.media_url && handleSelectMedia(p.product_id, p.media_url)}
                >
                  <div className="flex items-center gap-3">
                    {p.media_url && (
                      <img src={p.media_url} alt={p.name} className="w-10 h-10 object-cover rounded border border-slate-800" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-slate-200">{p.name}</div>
                      <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{p.summary}</div>
                    </div>
                  </div>
                  <button className="text-[10px] bg-cyan-600/20 text-cyan-400 px-2 py-1 rounded border border-cyan-500/30">
                    表示
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Realtime Transcript & Quick QA Test (8 cols) */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">
          {/* Transcript History */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 shadow-xl flex-1 flex flex-col min-h-[500px]">
            <div className="flex items-center justify-between mb-4 border-b border-slate-800/80 pb-3">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-400" />
                リアルタイム会話 Transcript ログ
              </h2>
              <span className="text-xs text-slate-500 font-mono">{logs.length} 件のログ</span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-2 max-h-[520px]">
              {logs.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-600 text-xs italic">
                  訪問者のマイク発話またはテキスト入力を待機中...
                </div>
              ) : (
                logs.map((log) => (
                  <div 
                    key={log.id} 
                    className={`flex flex-col ${log.speaker === 'user' ? 'items-end' : log.speaker === 'avatar' ? 'items-start' : 'items-center'}`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] text-slate-500 font-mono">{log.timestamp}</span>
                      <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                        log.speaker === 'user' 
                          ? 'bg-cyan-500/20 text-cyan-400' 
                          : log.speaker === 'avatar' 
                          ? 'bg-emerald-500/20 text-emerald-400' 
                          : 'bg-slate-800 text-slate-400'
                      }`}>
                        {log.speaker === 'user' ? '訪問者 (Visitor)' : log.speaker === 'avatar' ? '3D アバター' : 'システム'}
                      </span>
                    </div>

                    <div className={`max-w-[80%] rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
                      log.speaker === 'user'
                        ? 'bg-cyan-600 text-white rounded-br-none shadow-md shadow-cyan-600/10'
                        : log.speaker === 'avatar'
                        ? 'bg-slate-800 border border-slate-700 text-slate-100 rounded-bl-none'
                        : 'bg-slate-950 border border-slate-800/80 text-slate-400 text-center font-mono text-[11px]'
                    }`}>
                      {log.text}
                    </div>
                  </div>
                ))
              )}
              <div ref={logsEndRef} />
            </div>

            {/* Quick Test Prompt Input */}
            <form onSubmit={handleSendText} className="mt-4 flex gap-2 pt-3 border-t border-slate-800/80">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="手動テスト用メッセージを入力（例: 『製造業向けの画像検査AIについて教えて』）..."
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-4 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500 transition"
              />
              <button
                type="submit"
                className="bg-cyan-600 hover:bg-cyan-500 text-white px-5 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition shadow-lg shadow-cyan-600/20"
              >
                <Send className="w-3.5 h-3.5" />
                送信
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
