import '@xterm/xterm/css/xterm.css';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { Container, RotateCcw, Terminal as TerminalIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getAuthToken, getTerminalWsUrl } from '../services/serverOsClient';

interface TerminalModalProps {
  isOpen: boolean;
  mode: 'host' | 'container';
  containerId?: string;
  containerName?: string;
  hostname: string;
  isMockMode: boolean;
  onClose: () => void;
}

export function TerminalModal({
  isOpen,
  mode,
  containerId,
  containerName,
  hostname,
  isMockMode,
  onClose,
}: TerminalModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [connState, setConnState] = useState<'connecting' | 'connected' | 'closed' | 'error'>(
    'connecting',
  );
  const [statusMessage, setStatusMessage] = useState('');
  const [reconnectSeed, setReconnectSeed] = useState(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      fontSize: 13,
      lineHeight: 1.35,
      theme: {
        background: '#0F1014',
        foreground: '#E4E2E6',
        cursor: '#B8C4FF',
        selectionBackground: 'rgba(184, 196, 255, 0.25)',
        black: '#1A1B20',
        red: '#FFB4AB',
        green: '#A6D5B0',
        yellow: '#F2C97D',
        blue: '#9ECAFF',
        magenta: '#E2BBE9',
        cyan: '#8CD7DC',
        white: '#E4E2E6',
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);

    const safeFit = () => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore fit timing error while dialog animates
      }
    };
    const fitTimer = window.setTimeout(safeFit, 40);

    if (isMockMode) {
      setConnState('connected');
      setStatusMessage('Preview Shell (Simulated)');
      const promptHost = mode === 'container' ? containerName || containerId || 'container' : hostname;
      const promptCwd = mode === 'container' ? '/' : '~';
      const prompt = `\x1b[38;2;166;213;176mroot@${promptHost}\x1b[0m:\x1b[38;2;184;196;255m${promptCwd}\x1b[0m# `;

      term.writeln(
        `\x1b[1;34mAetherOS Interactive Terminal\x1b[0m (${
          mode === 'container' ? `docker exec -it ${containerName || containerId}` : 'Ubuntu 24.04 LTS Host Shell'
        })`,
      );
      term.writeln('\x1b[90mType "help" for available preview commands or "exit" to close.\x1b[0m');
      term.write(prompt);

      let currentLine = '';
      const history: string[] = [];
      let historyIdx = -1;

      const runPreviewCommand = (rawCmd: string) => {
        const cmd = rawCmd.trim();
        if (cmd) {
          history.unshift(cmd);
          historyIdx = -1;
        }
        if (!cmd) {
          term.write(prompt);
          return;
        }
        if (cmd === 'clear') {
          term.clear();
          term.write(prompt);
          return;
        }
        if (cmd === 'exit') {
          onCloseRef.current();
          return;
        }
        if (cmd === 'help') {
          term.writeln('Available preview commands: help, ls, pwd, whoami, uname -a, docker ps, nvidia-smi, free -h, clear, exit');
        } else if (cmd === 'pwd') {
          term.writeln(mode === 'container' ? '/config' : '/opt/server-os');
        } else if (cmd === 'whoami') {
          term.writeln('root');
        } else if (cmd === 'uname -a') {
          term.writeln(`Linux ${hostname} 6.8.0-49-generic #49-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`);
        } else if (cmd === 'ls' || cmd === 'ls -la') {
          term.writeln(
            mode === 'container'
              ? 'bin  config  data  defaults  docker-mods  etc  lib  run  usr  var'
              : 'apps  app-overrides.json  backups  backend  dist  node_modules  package.json  settings.json',
          );
        } else if (cmd === 'docker ps') {
          term.writeln('CONTAINER ID   IMAGE                        STATUS          NAMES');
          term.writeln('c8f1a29b4410   jellyfin/jellyfin:latest     Up 6 days       jellyfin');
          term.writeln('9a32f1e08241   localai/localai:latest       Up 3 days       localai');
          term.writeln('71b042de1092   ghcr.io/immich-app/server    Up 5 days       immich');
        } else if (cmd === 'nvidia-smi') {
          term.writeln('GPU 0: NVIDIA RTX A2000 12GB | Driver 560.35.03 | Temp 52C | Util 24% | VRAM 2510MiB / 12288MiB');
        } else if (cmd === 'free -h') {
          term.writeln('               total        used        free      shared  buff/cache   available');
          term.writeln('Mem:            64Gi        24Gi        18Gi       412Mi        22Gi        39Gi');
        } else {
          term.writeln(`bash: ${cmd.split(' ')[0]}: executed in preview sandbox`);
        }
        term.write(prompt);
      };

      const dataSub = term.onData((data) => {
        if (data === '\r') {
          term.writeln('');
          const toRun = currentLine;
          currentLine = '';
          runPreviewCommand(toRun);
        } else if (data === '\u0003') {
          currentLine = '';
          term.writeln('^C');
          term.write(prompt);
        } else if (data === '\u000c') {
          term.clear();
          term.write(prompt + currentLine);
        } else if (data === '\u007f') {
          if (currentLine.length > 0) {
            currentLine = currentLine.slice(0, -1);
            term.write('\b \b');
          }
        } else if (data === '\x1b[A') {
          if (history.length > 0 && historyIdx + 1 < history.length) {
            historyIdx += 1;
            const prev = history[historyIdx];
            term.write(`\r\x1b[2K${prompt}${prev}`);
            currentLine = prev;
          }
        } else if (data === '\x1b[B') {
          if (historyIdx > 0) {
            historyIdx -= 1;
            const next = history[historyIdx];
            term.write(`\r\x1b[2K${prompt}${next}`);
            currentLine = next;
          } else if (historyIdx === 0) {
            historyIdx = -1;
            term.write(`\r\x1b[2K${prompt}`);
            currentLine = '';
          }
        } else if (data >= ' ') {
          currentLine += data;
          term.write(data);
        }
      });

      let fitPending = false;
      const ro = new ResizeObserver(() => {
        if (fitPending) return;
        fitPending = true;
        window.requestAnimationFrame(() => {
          fitPending = false;
          safeFit();
        });
      });
      ro.observe(containerRef.current);

      return () => {
        window.clearTimeout(fitTimer);
        ro.disconnect();
        dataSub.dispose();
        term.dispose();
      };
    }

    // Live Mode WebSocket PTY session
    setConnState('connecting');
    setStatusMessage('Authenticating WebSocket PTY...');
    const ws = new WebSocket(getTerminalWsUrl());

    ws.onopen = () => {
      safeFit();
      ws.send(
        JSON.stringify({
          type: 'auth',
          token: getAuthToken() || '',
          mode,
          containerId,
          cols: term.cols || 96,
          rows: term.rows || 28,
        }),
      );
      setStatusMessage('Verifying session...');
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'ready') {
          setConnState('connected');
          setStatusMessage(
            mode === 'container' ? `Attached to ${containerName || containerId}` : 'Live Host Shell',
          );
          term.focus();
        } else if (msg.type === 'output' && typeof msg.data === 'string') {
          term.write(msg.data);
        } else if (msg.type === 'error') {
          setConnState('error');
          setStatusMessage(msg.message || 'Terminal session error');
          term.writeln(`\r\n\x1b[31m[AetherOS Terminal Error]: ${msg.message}\x1b[0m`);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      setConnState('error');
      setStatusMessage('WebSocket terminal connection error');
    };

    ws.onclose = () => {
      setConnState((prev) => (prev === 'error' ? 'error' : 'closed'));
      term.writeln('\r\n\x1b[90m[Session closed]\x1b[0m');
    };

    const dataSub = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const resizeSub = term.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });

    let fitPending = false;
    const ro = new ResizeObserver(() => {
      if (fitPending) return;
      fitPending = true;
      window.requestAnimationFrame(() => {
        fitPending = false;
        safeFit();
      });
    });
    ro.observe(containerRef.current);

    return () => {
      window.clearTimeout(fitTimer);
      ro.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      ws.close();
      term.dispose();
    };
  }, [isOpen, mode, containerId, containerName, hostname, isMockMode, reconnectSeed]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080f]/52 p-2 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Web Terminal"
    >
      <div className="flex h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl liquid-glass-sheet ">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.14] bg-white/[0.065] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              {mode === 'container' ? (
                <Container className="h-5 w-5" />
              ) : (
                <TerminalIcon className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-semibold text-[#E4E2E6]">
                  {mode === 'container'
                    ? `Container Shell — ${containerName || containerId}`
                    : `Host Terminal — ${hostname}`}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                    connState === 'connected'
                      ? 'bg-[#21422C] text-[#A6D5B0]'
                      : connState === 'error'
                        ? 'bg-[#4D2D31] text-[#FFDAD6]'
                        : 'bg-white/[0.11] text-[#C4C6D0]'
                  }`}
                >
                  {connState === 'connected'
                    ? 'Connected'
                    : connState === 'connecting'
                      ? 'Connecting'
                      : connState === 'error'
                        ? 'Error'
                        : 'Closed'}
                </span>
              </div>
              <p className="text-xs text-[#9E9FA8]">{statusMessage}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReconnectSeed((s) => s + 1)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.11] px-3.5 py-2 text-xs font-medium text-[#E4E2E6] transition hover:bg-white/[0.19]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reconnect
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close terminal"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.11] text-[#C4C6D0] transition hover:bg-white/[0.19] hover:text-[#E4E2E6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Xterm Surface */}
        <div className="min-h-0 flex-1 overflow-hidden bg-[#0F1014] p-3">
          <div ref={containerRef} className="h-full w-full overflow-hidden" />
        </div>
      </div>
    </div>
  );
}
