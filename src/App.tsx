import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GameState, Card, Player, Region } from './types';
import { GOP3_REGIONS, REFERENCE_WIDTH, REFERENCE_HEIGHT } from './detector/regions';
import { initOCR, terminateOCR } from './detector/ocr';
import { buildGameState, GameBounds as StateBounds } from './detector/stateBuilder';

// ─── Types ────────────────────────────────────────────

interface SourceInfo { id: string; name: string; thumbnail: string; }

interface GameBounds {
  x: number; y: number;
  width: number; height: number;
  captureWidth: number; captureHeight: number;
}

// ─── Constants ────────────────────────────────────────

const REGION_COLORS: Record<string, string> = {
  holeCard1: '#ff4444', holeCard2: '#ff4444',
  communityCard1: '#44ff44', communityCard2: '#44ff44', communityCard3: '#44ff44',
  communityCard4: '#44ff44', communityCard5: '#44ff44',
  pot: '#ffff44', userStack: '#44ffff',
  opponentLeft: '#ff8844', opponentRight: '#ff8844', opponentTop: '#ff8844',
  betLeft: '#ff44ff', betCenter: '#ff44ff', betRight: '#ff44ff', betTop: '#ff44ff',
  actionsBar: '#8888ff', dealerZone: '#888888',
};

const SUIT_SYMBOL: Record<string, string> = {
  hearts: '\u2665', diamonds: '\u2666', clubs: '\u2663', spades: '\u2660', unknown: '?',
};
const SUIT_COLOR: Record<string, string> = {
  hearts: '#e53935', diamonds: '#e53935', clubs: '#212121', spades: '#212121', unknown: '#999',
};

// ─── Card component ───────────────────────────────────

function CardVisual({ card, size = 'md' }: { card: Card; size?: 'sm' | 'md' | 'lg' }) {
  const dims = {
    sm:  { w: 38,  h: 54,  rank: 13, suit: 14 },
    md:  { w: 52,  h: 74,  rank: 17, suit: 18 },
    lg:  { w: 66,  h: 94,  rank: 22, suit: 24 },
  };
  const d = dims[size];
  const color = SUIT_COLOR[card.suit] || '#999';
  const isUnknown = card.rank === 'unknown' && card.suit === 'unknown';

  if (isUnknown) {
    return (
      <div style={{
        width: d.w, height: d.h, borderRadius: 6,
        background: 'linear-gradient(135deg, #1a237e 0%, #283593 100%)',
        border: '2px solid #3949ab',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
      }}>
        <span style={{ color: '#5c6bc0', fontSize: d.suit, fontWeight: 700 }}>?</span>
      </div>
    );
  }

  return (
    <div style={{
      width: d.w, height: d.h, borderRadius: 6,
      background: 'linear-gradient(180deg, #ffffff 0%, #f5f5f5 100%)',
      border: '1.5px solid #ccc',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', position: 'relative',
      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
      fontFamily: "'Georgia', serif",
    }}>
      <span style={{ position: 'absolute', top: 3, left: 5, fontSize: d.rank - 3, fontWeight: 700, color, lineHeight: 1 }}>
        {card.rank}
      </span>
      <span style={{ position: 'absolute', top: d.rank, left: 5, fontSize: d.rank - 5, color, lineHeight: 1 }}>
        {SUIT_SYMBOL[card.suit]}
      </span>
      <span style={{ fontSize: d.suit, color, lineHeight: 1 }}>
        {SUIT_SYMBOL[card.suit]}
      </span>
    </div>
  );
}

function CardBack({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const d = size === 'sm' ? { w: 30, h: 42 } : { w: 40, h: 56 };
  return (
    <div style={{
      width: d.w, height: d.h, borderRadius: 5,
      background: 'linear-gradient(135deg, #1565c0 0%, #0d47a1 100%)',
      border: '1.5px solid #1976d2',
      boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        width: d.w - 8, height: d.h - 8, borderRadius: 3,
        border: '1px solid rgba(255,255,255,0.15)',
        background: 'repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(255,255,255,0.05) 3px, rgba(255,255,255,0.05) 6px)',
      }} />
    </div>
  );
}

function DealerButton() {
  return (
    <div style={{
      width: 24, height: 24, borderRadius: '50%',
      background: 'linear-gradient(180deg, #fff9c4 0%, #f9a825 100%)',
      border: '2px solid #f57f17',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 11, fontWeight: 900, color: '#333',
      boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
    }}>D</div>
  );
}

function PlayerSeat({ player, cards, isDealer, position }: {
  player: Player;
  cards?: [Card, Card] | null;
  isDealer: boolean;
  position: 'bottom' | 'left' | 'right' | 'top';
}) {
  const folded = !player.hasCards;
  const isUser = player.isUser;

  return (
    <div style={{
      display: 'flex',
      flexDirection: position === 'left' || position === 'right' ? 'row' : 'column',
      gap: 8,
      alignItems: 'center',
      opacity: folded ? 0.35 : 1,
      filter: folded ? 'grayscale(0.7)' : 'none',
      transition: 'opacity 0.3s',
    }}>
      <div style={{ display: 'flex', gap: 3 }}>
        {folded ? (
          <div style={{
            fontSize: 11, color: '#ef5350', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: 1, padding: '4px 10px',
            background: 'rgba(239,83,80,0.15)', borderRadius: 4,
            border: '1px solid rgba(239,83,80,0.3)',
          }}>Couché</div>
        ) : isUser && cards ? (
          <>
            <CardVisual card={cards[0]} size={position === 'bottom' ? 'lg' : 'md'} />
            <CardVisual card={cards[1]} size={position === 'bottom' ? 'lg' : 'md'} />
          </>
        ) : (
          <>
            <CardBack size={position === 'bottom' ? 'md' : 'sm'} />
            <CardBack size={position === 'bottom' ? 'md' : 'sm'} />
          </>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {isDealer && <DealerButton />}
          <div style={{
            background: isUser
              ? 'linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%)'
              : 'linear-gradient(135deg, #37474f 0%, #455a64 100%)',
            borderRadius: 8, padding: '4px 12px',
            border: isUser ? '1.5px solid #4caf50' : '1.5px solid #607d8b',
            boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: isUser ? '#a5d6a7' : '#cfd8dc', textAlign: 'center' }}>
              {player.name}
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, textAlign: 'center', color: isUser ? '#66bb6a' : '#eceff1' }}>
              {player.stack.toLocaleString('fr-FR')}
            </div>
          </div>
        </div>
        {player.currentBet > 0 && (
          <div style={{
            background: 'rgba(0,0,0,0.6)', border: '2px solid #ffd54f',
            borderRadius: 20, padding: '2px 10px', fontSize: 12, fontWeight: 700, color: '#ffd54f',
          }}>
            {player.currentBet.toLocaleString('fr-FR')}
          </div>
        )}
      </div>
    </div>
  );
}

function PokerTableView({ gameState }: { gameState: GameState }) {
  const userPlayer   = gameState.players.find(p => p.position === 'bottom');
  const leftPlayer   = gameState.players.find(p => p.position === 'left');
  const rightPlayer  = gameState.players.find(p => p.position === 'right');
  const topPlayer    = gameState.players.find(p => p.position === 'top');

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{
        width: '100%', maxWidth: 560, aspectRatio: '1.6 / 1',
        background: 'radial-gradient(ellipse at center, #2e7d32 0%, #1b5e20 60%, #0d3b0f 100%)',
        borderRadius: '50%', position: 'relative',
        border: '8px solid #5d4037',
        boxShadow: 'inset 0 0 40px rgba(0,0,0,0.3), 0 4px 20px rgba(0,0,0,0.5)',
      }}>
        <div style={{ position: 'absolute', inset: 12, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.08)' }} />

        {/* Community cards */}
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -70%)', display: 'flex', gap: 4 }}>
          {gameState.communityCards.length > 0
            ? gameState.communityCards.map((c, i) => <CardVisual key={i} card={c} size="md" />)
            : <div style={{ color: 'rgba(255,255,255,0.15)', fontSize: 12, fontStyle: 'italic' }}>Pas de cartes communes</div>
          }
          {gameState.communityCards.length > 0 && gameState.communityCards.length < 5 &&
            Array.from({ length: 5 - gameState.communityCards.length }).map((_, i) => (
              <div key={i} style={{ width: 52, height: 74, borderRadius: 6, border: '1.5px dashed rgba(255,255,255,0.1)' }} />
            ))
          }
        </div>

        {/* Pot */}
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, 20%)', textAlign: 'center' }}>
          <div style={{
            background: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: '4px 18px',
            backdropFilter: 'blur(4px)', border: '1px solid rgba(255,215,0,0.3)',
          }}>
            <div style={{ fontSize: 10, color: '#bdbdbd', letterSpacing: 1, textTransform: 'uppercase' }}>Pot</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: '#ffd54f' }}>
              {gameState.pot.toLocaleString('fr-FR')}
            </div>
          </div>
        </div>

        {topPlayer && (
          <div style={{ position: 'absolute', top: -30, left: '50%', transform: 'translateX(-50%)' }}>
            <PlayerSeat player={topPlayer} isDealer={gameState.dealerPosition === 'top'} position="top" />
          </div>
        )}
        {leftPlayer && (
          <div style={{ position: 'absolute', left: -20, top: '50%', transform: 'translateY(-50%)' }}>
            <PlayerSeat player={leftPlayer} isDealer={gameState.dealerPosition === 'left'} position="left" />
          </div>
        )}
        {rightPlayer && (
          <div style={{ position: 'absolute', right: -20, top: '50%', transform: 'translateY(-50%)' }}>
            <PlayerSeat player={rightPlayer} isDealer={gameState.dealerPosition === 'right'} position="right" />
          </div>
        )}
      </div>

      {userPlayer && (
        <div style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)' }}>
          <PlayerSeat player={userPlayer} cards={gameState.holeCards} isDealer={gameState.dealerPosition === 'bottom'} position="bottom" />
        </div>
      )}
    </div>
  );
}

function ActionsBar({ actions }: { actions: string[] }) {
  if (actions.length === 0) return null;
  const actionStyles: Record<string, { bg: string; border: string }> = {
    'SE COUCHER': { bg: '#b71c1c', border: '#e53935' },
    'FOLD': { bg: '#b71c1c', border: '#e53935' },
    'CHECK': { bg: '#1565c0', border: '#42a5f5' },
    'SUIVRE': { bg: '#1565c0', border: '#42a5f5' },
    'CALL': { bg: '#1565c0', border: '#42a5f5' },
    'AUGMENTER': { bg: '#e65100', border: '#ff9800' },
    'RAISE': { bg: '#e65100', border: '#ff9800' },
    'MISER': { bg: '#e65100', border: '#ff9800' },
    'TAPIS': { bg: '#6a1b9a', border: '#ab47bc' },
    'ALL IN': { bg: '#6a1b9a', border: '#ab47bc' },
  };
  function getStyle(a: string) {
    const u = a.toUpperCase();
    for (const [k, s] of Object.entries(actionStyles)) if (u.includes(k)) return s;
    return { bg: '#37474f', border: '#607d8b' };
  }
  return (
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '8px 16px', flexWrap: 'wrap' }}>
      {actions.map((a, i) => {
        const s = getStyle(a);
        return (
          <div key={i} style={{
            background: s.bg, border: `1.5px solid ${s.border}`, borderRadius: 8,
            padding: '6px 16px', fontSize: 12, fontWeight: 700, color: '#fff',
            textTransform: 'uppercase', letterSpacing: 0.5,
          }}>
            {a}
          </div>
        );
      })}
    </div>
  );
}

// ─── Source Picker Modal ──────────────────────────────

function SourcePicker({ onSelect, onClose }: {
  onSelect: (source: SourceInfo) => void;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!window.electronAPI) return;
    window.electronAPI.getSources().then(s => {
      setSources(s);
      setLoading(false);
    });
  }, []);

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.8)', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
    }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: '#161b22', borderRadius: 12, padding: 24,
        border: '1px solid #30363d', maxWidth: 700, width: '90%',
        maxHeight: '80vh', overflow: 'auto',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 16, color: '#58a6ff' }}>
            Choisir la source à capturer
          </h2>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', color: '#8b949e',
            fontSize: 20, cursor: 'pointer', lineHeight: 1,
          }}>×</button>
        </div>
        <p style={{ color: '#8b949e', fontSize: 12, margin: '0 0 16px' }}>
          Sélectionne la fenêtre du navigateur qui affiche GOP3.
          Cela permet de capturer uniquement le jeu et non tout l'écran.
        </p>

        {loading ? (
          <div style={{ color: '#8b949e', textAlign: 'center', padding: 20 }}>Chargement des sources...</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {sources.map(s => (
              <button
                key={s.id}
                onClick={() => { onSelect(s); onClose(); }}
                style={{
                  background: '#21262d', border: '1px solid #30363d', borderRadius: 8,
                  padding: 0, cursor: 'pointer', overflow: 'hidden',
                  transition: 'border-color 0.15s', textAlign: 'left',
                }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = '#58a6ff')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = '#30363d')}
              >
                <img src={s.thumbnail} alt={s.name}
                  style={{ width: '100%', display: 'block', borderRadius: '7px 7px 0 0' }} />
                <div style={{
                  padding: '6px 10px', fontSize: 11, color: '#c9d1d9',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {s.name}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────

export default function App() {
  const [frame, setFrame]               = useState<string | null>(null);
  const [gameState, setGameState]       = useState<GameState | null>(null);
  const [isCapturing, setIsCapturing]   = useState(false);
  const [ocrReady, setOcrReady]         = useState(false);
  const [latency, setLatency]           = useState(0);
  const [fps, setFps]                   = useState(0);
  const [showRegions, setShowRegions]   = useState(true);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [calibrating, setCalibrating]   = useState(false);
  const [activeTab, setActiveTab]       = useState<'table' | 'debug'>('table');
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [selectedSource, setSelectedSource] = useState<SourceInfo | null>(null);
  const [setupDone, setSetupDone]           = useState(false);

  // Game bounds: allows user to define the sub-area of the capture that contains the game
  const [gameBounds, setGameBounds]     = useState<GameBounds | null>(null);
  const [settingBounds, setSettingBounds] = useState<'idle' | 'first-click' | 'second-click'>('idle');
  const [boundsP1, setBoundsP1]         = useState<{x:number;y:number}|null>(null);
  const [boundsP2, setBoundsP2]         = useState<{x:number;y:number}|null>(null);

  const canvasRef          = useRef<HTMLCanvasElement>(null);
  const frameCountRef      = useRef(0);
  const lastFpsTimeRef     = useRef(Date.now());
  const processingRef      = useRef(false);
  const gameBoundsRef      = useRef<GameBounds | null>(null);

  useEffect(() => {
    initOCR(4).then(() => setOcrReady(true));
    // Auto-open source picker when Electron API is available
    const timer = setTimeout(() => {
      if (window.electronAPI) setShowSourcePicker(true);
    }, 800);
    return () => { terminateOCR(); clearTimeout(timer); };
  }, []);

  // Keep gameBoundsRef in sync so processFrame always uses the latest bounds
  useEffect(() => { gameBoundsRef.current = gameBounds; }, [gameBounds]);

  const processFrame = useCallback(async (base64: string) => {
    if (processingRef.current) return;
    processingRef.current = true;
    const start = performance.now();
    try {
      const bounds = gameBoundsRef.current as StateBounds | null;
      const state = await buildGameState(base64, bounds);
      setGameState(state);
    } catch (err) {
      console.error('State build error:', err);
    }
    setLatency(Math.round(performance.now() - start));
    frameCountRef.current++;
    const now = Date.now();
    if (now - lastFpsTimeRef.current >= 1000) {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
      lastFpsTimeRef.current = now;
    }
    processingRef.current = false;
  }, []);

  useEffect(() => {
    if (!window.electronAPI) return;
    window.electronAPI.onFrameUpdate((base64: string) => {
      setFrame(base64);
      if (ocrReady) processFrame(base64);
    });
    return () => { window.electronAPI.removeFrameListener(); };
  }, [ocrReady, processFrame]);

  // Draw screenshot + regions + bounds selection
  useEffect(() => {
    if (!frame || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d')!;
    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      // Draw game bounds rectangle
      if (gameBounds) {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 3;
        ctx.setLineDash([]);
        ctx.strokeRect(gameBounds.x, gameBounds.y, gameBounds.width, gameBounds.height);
        ctx.fillStyle = 'rgba(0,229,255,0.07)';
        ctx.fillRect(gameBounds.x, gameBounds.y, gameBounds.width, gameBounds.height);
        ctx.fillStyle = '#00e5ff';
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`Zone jeu: ${gameBounds.width}×${gameBounds.height}`, gameBounds.x + 4, gameBounds.y - 5);
      }

      // Draw first click point while selecting bounds
      if (boundsP1 && settingBounds === 'second-click') {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 3]);
        ctx.beginPath();
        ctx.arc(boundsP1.x, boundsP1.y, 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (showRegions && gameBounds) {
        for (const [key, region] of Object.entries(GOP3_REGIONS)) {
          const scaleX = gameBounds.width / REFERENCE_WIDTH;
          const scaleY = gameBounds.height / REFERENCE_HEIGHT;
          const s = {
            x: gameBounds.x + region.x * scaleX,
            y: gameBounds.y + region.y * scaleY,
            width: region.width * scaleX,
            height: region.height * scaleY,
          };
          const color = REGION_COLORS[key] || '#fff';
          ctx.strokeStyle = color;
          ctx.lineWidth = selectedRegion === key ? 3 : 1.5;
          ctx.setLineDash(selectedRegion === key ? [] : [4, 2]);
          ctx.strokeRect(s.x, s.y, s.width, s.height);
          ctx.fillStyle = color;
          ctx.font = '10px monospace';
          ctx.fillText(key, s.x + 2, s.y - 3);
        }
        ctx.setLineDash([]);
      }
    };
    img.src = frame;
  }, [frame, showRegions, selectedRegion, gameBounds, boundsP1, settingBounds]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const px = Math.round((e.clientX - rect.left) * (canvas.width / rect.width));
    const py = Math.round((e.clientY - rect.top) * (canvas.height / rect.height));

    if (settingBounds === 'first-click') {
      setBoundsP1({ x: px, y: py });
      setBoundsP2(null);
      setSettingBounds('second-click');
    } else if (settingBounds === 'second-click' && boundsP1) {
      const x = Math.min(px, boundsP1.x);
      const y = Math.min(py, boundsP1.y);
      const w = Math.abs(px - boundsP1.x);
      const h = Math.abs(py - boundsP1.y);
      if (w > 50 && h > 50) {
        setGameBounds({ x, y, width: w, height: h, captureWidth: canvas.width, captureHeight: canvas.height });
        setBoundsP2({ x: px, y: py });
      }
      setSettingBounds('idle');
      setCalibrating(false);
    }
  }, [settingBounds, boundsP1]);

  const handleSelectSource = (src: SourceInfo) => {
    setSelectedSource(src);
    window.electronAPI?.setSource(src.id);
    setGameBounds(null);
    setBoundsP1(null);
    setBoundsP2(null);
    setSetupDone(false);
  };

  const handleSetupComplete = () => {
    setSetupDone(true);
    window.electronAPI?.startCapture();
    setIsCapturing(true);
  };

  const toggleCapture = () => {
    if (isCapturing) { window.electronAPI?.stopCapture(); setIsCapturing(false); }
    else { window.electronAPI?.startCapture(); setIsCapturing(true); }
  };

  const startBoundsSelection = () => {
    setCalibrating(true);
    setSettingBounds('first-click');
    setActiveTab('table'); // stay on preview
    // Make sure the preview is visible
  };

  const cursorStyle = settingBounds !== 'idle' ? 'crosshair' : calibrating ? 'crosshair' : 'default';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0d1117', color: '#e0e0e0', fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}>

      {/* ─── Header ─── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid #21262d', background: '#161b22', flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#58a6ff', letterSpacing: -0.3 }}>
          GOP3 Assistant
        </div>

        {/* Source selector */}
        <button
          onClick={() => setShowSourcePicker(true)}
          style={{
            padding: '5px 12px', borderRadius: 6, border: '1px solid #30363d',
            background: '#21262d', color: selectedSource ? '#c9d1d9' : '#8b949e',
            fontSize: 11, cursor: 'pointer', maxWidth: 180,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}
          title="Choisir quelle fenêtre capturer"
        >
          {selectedSource ? `\uD83D\uDCFA  ${selectedSource.name}` : '\uD83D\uDCFA  Choisir fenêtre...'}
        </button>

        {/* Bounds button */}
        <button
          onClick={startBoundsSelection}
          disabled={!frame}
          title="Délimite la zone de jeu dans la capture"
          style={{
            padding: '5px 12px', borderRadius: 6, fontSize: 11, fontWeight: 600,
            border: '1px solid #30363d',
            background: settingBounds !== 'idle' ? '#f0883e' : gameBounds ? '#1f6319' : '#21262d',
            color: '#fff', cursor: frame ? 'pointer' : 'not-allowed',
          }}
        >
          {settingBounds === 'first-click' ? '\uD83D\uDCCC Clic coin haut-gauche...' : settingBounds === 'second-click' ? '\uD83D\uDCCC Clic coin bas-droite...' : gameBounds ? '\u2705 Zone définie' : '\uD83C\uDFAF Définir zone jeu'}
        </button>

        {gameBounds && (
          <button onClick={() => { setGameBounds(null); setBoundsP1(null); setBoundsP2(null); }} style={{
            padding: '5px 10px', borderRadius: 6, fontSize: 11, border: '1px solid #30363d',
            background: '#21262d', color: '#8b949e', cursor: 'pointer',
          }}>
            ✕ Zone
          </button>
        )}

        {/* Capture */}
        <button onClick={toggleCapture} disabled={!ocrReady} style={{
          padding: '5px 14px', borderRadius: 6, border: 'none', fontWeight: 600, fontSize: 12,
          background: isCapturing ? '#da3633' : '#238636', color: '#fff',
          cursor: ocrReady ? 'pointer' : 'not-allowed',
        }}>
          {isCapturing ? '\u25A0  Stop' : '\u25B6  Capture'}
        </button>

        {/* Tabs */}
        <div style={{ display: 'flex', background: '#21262d', borderRadius: 6, overflow: 'hidden', border: '1px solid #30363d' }}>
          {(['table', 'debug'] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)} style={{
              padding: '4px 14px', border: 'none', fontSize: 11, fontWeight: 600, cursor: 'pointer',
              background: activeTab === tab ? '#388bfd26' : 'transparent',
              color: activeTab === tab ? '#58a6ff' : '#8b949e',
              borderBottom: activeTab === tab ? '2px solid #58a6ff' : '2px solid transparent',
            }}>
              {tab === 'table' ? 'Table' : 'Debug'}
            </button>
          ))}
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 12, fontSize: 11, color: '#8b949e' }}>
          <span style={{ color: ocrReady ? '#3fb950' : '#f0883e' }}>
            {ocrReady ? '\u25CF OCR' : '\u25CB OCR...'}
          </span>
          <span>{fps} fps</span>
          <span>{latency}ms</span>
        </div>
      </div>

      {/* ─── Setup wizard / calibration hint ─── */}
      {settingBounds !== 'idle' ? (
        <div style={{ background: '#f0883e', color: '#000', padding: '7px 16px', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
          {settingBounds === 'first-click'
            ? '👆 Étape 1/2 — Clique sur le coin HAUT-GAUCHE de l\'interface de jeu dans la capture'
            : '👆 Étape 2/2 — Clique sur le coin BAS-DROITE de l\'interface de jeu'}
        </div>
      ) : !selectedSource ? (
        <div style={{ background: '#21262d', borderBottom: '1px solid #f0883e', padding: '7px 16px', fontSize: 12, color: '#f0883e', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>⚠️</span>
          <span><strong>Étape 1 :</strong> Clique sur <strong>"📺 Choisir fenêtre..."</strong> et sélectionne la fenêtre de ton jeu de poker.</span>
        </div>
      ) : isCapturing && !gameBounds ? (
        <div style={{ background: '#21262d', borderBottom: '1px solid #f0883e', padding: '7px 16px', fontSize: 12, color: '#f0883e', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span>📐</span>
          <span><strong>Étape 2 :</strong> Clique sur <strong>"🎯 Définir zone jeu"</strong> et délimite la zone de jeu dans la capture pour que la détection soit précise.</span>
          <button onClick={startBoundsSelection} style={{
            marginLeft: 8, padding: '3px 12px', borderRadius: 4,
            background: '#f0883e', border: 'none', color: '#000',
            fontWeight: 700, fontSize: 11, cursor: 'pointer',
          }}>
            🎯 Définir maintenant
          </button>
        </div>
      ) : null}

      {/* ─── Body ─── */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* Left: Screenshot preview */}
        <div style={{ flex: 1, overflow: 'auto', padding: 12, background: '#0d1117', display: 'flex', flexDirection: 'column' }}>
          {frame ? (
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              style={{ maxWidth: '100%', cursor: cursorStyle, borderRadius: 8, border: '1px solid #21262d' }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, gap: 20 }}>
              {!ocrReady ? (
                <div style={{ textAlign: 'center', color: '#8b949e' }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>⚙️</div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>Chargement du moteur OCR...</div>
                  <div style={{ fontSize: 11, marginTop: 4, color: '#484f58' }}>Tesseract.js se charge (30–60 sec au premier lancement)</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 380, width: '90%' }}>
                  <div style={{ textAlign: 'center', color: '#58a6ff', fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
                    🃏 GOP3 Assistant — Configuration
                  </div>
                  {/* Step 1 */}
                  <div style={{
                    padding: '12px 16px', borderRadius: 8,
                    background: selectedSource ? 'rgba(63,185,80,0.1)' : 'rgba(88,166,255,0.1)',
                    border: `1px solid ${selectedSource ? '#3fb950' : '#58a6ff'}`,
                  }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: selectedSource ? '#3fb950' : '#58a6ff', marginBottom: 6 }}>
                      {selectedSource ? '✅ Étape 1 — Fenêtre sélectionnée' : '📺 Étape 1 — Sélectionner la fenêtre'}
                    </div>
                    {selectedSource ? (
                      <div style={{ fontSize: 11, color: '#8b949e' }}>
                        <strong style={{ color: '#c9d1d9' }}>{selectedSource.name}</strong>
                        <button onClick={() => setShowSourcePicker(true)} style={{ marginLeft: 8, background: 'none', border: 'none', color: '#58a6ff', cursor: 'pointer', fontSize: 10 }}>Changer</button>
                      </div>
                    ) : (
                      <button onClick={() => setShowSourcePicker(true)} style={{
                        padding: '6px 16px', borderRadius: 6, border: 'none',
                        background: '#58a6ff', color: '#000', fontWeight: 700,
                        fontSize: 12, cursor: 'pointer', width: '100%',
                      }}>
                        Choisir la fenêtre de jeu
                      </button>
                    )}
                  </div>

                  {/* Step 2 */}
                  <div style={{
                    padding: '12px 16px', borderRadius: 8,
                    background: selectedSource ? 'rgba(88,166,255,0.1)' : 'rgba(72,79,88,0.3)',
                    border: `1px solid ${selectedSource ? '#58a6ff' : '#30363d'}`,
                    opacity: selectedSource ? 1 : 0.5,
                  }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#58a6ff', marginBottom: 6 }}>
                      ▶ Étape 2 — Démarrer la capture
                    </div>
                    <button
                      onClick={toggleCapture}
                      disabled={!selectedSource}
                      style={{
                        padding: '6px 16px', borderRadius: 6, border: 'none',
                        background: selectedSource ? '#238636' : '#333',
                        color: '#fff', fontWeight: 700, fontSize: 12,
                        cursor: selectedSource ? 'pointer' : 'not-allowed', width: '100%',
                      }}
                    >
                      ▶ Démarrer la capture
                    </button>
                  </div>

                  <div style={{ fontSize: 10, color: '#484f58', textAlign: 'center' }}>
                    Après démarrage, définis la zone de jeu avec "🎯 Définir zone jeu" dans la barre du haut
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right panel */}
        <div style={{ width: 460, borderLeft: '1px solid #21262d', overflow: 'auto', background: '#161b22', display: 'flex', flexDirection: 'column' }}>
          {activeTab === 'table' ? (
            gameState ? (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div style={{ flex: 1, minHeight: 340 }}>
                  <PokerTableView gameState={gameState} />
                </div>
                <div style={{ borderTop: '1px solid #21262d', padding: '8px 0' }}>
                  <ActionsBar actions={gameState.availableActions} />
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: '#484f58', fontSize: 13 }}>
                En attente de données...
              </div>
            )
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11, fontFamily: 'monospace' }}>
              <div style={{ padding: 10, borderBottom: '1px solid #21262d', display: 'flex', gap: 8, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#8b949e' }}>
                  <input type="checkbox" checked={showRegions} onChange={e => setShowRegions(e.target.checked)} />
                  Régions
                </label>
                {gameBounds && (
                  <span style={{ color: '#3fb950', fontSize: 10 }}>
                    Zone: {gameBounds.x},{gameBounds.y} → {gameBounds.width}×{gameBounds.height}px
                  </span>
                )}
              </div>

              <div style={{ padding: 10, borderBottom: '1px solid #21262d', maxHeight: 130, overflow: 'auto' }}>
                <div style={{ color: '#58a6ff', fontWeight: 600, marginBottom: 4 }}>Régions</div>
                {Object.keys(GOP3_REGIONS).map(key => (
                  <div key={key} onClick={() => setSelectedRegion(selectedRegion === key ? null : key)} style={{
                    padding: '2px 6px', cursor: 'pointer', borderRadius: 3,
                    background: selectedRegion === key ? '#21262d' : 'transparent',
                    color: REGION_COLORS[key] || '#8b949e',
                  }}>
                    {key}
                  </div>
                ))}
              </div>

              <div style={{ padding: 10, flex: 1, overflow: 'auto' }}>
                <div style={{ color: '#58a6ff', fontWeight: 600, marginBottom: 4 }}>OCR Brut</div>
                {gameState?.rawOCRDebug ? Object.entries(gameState.rawOCRDebug).map(([key, val]) => (
                  <div key={key} style={{ marginBottom: 3 }}>
                    <span style={{ color: REGION_COLORS[key] || '#8b949e' }}>{key}:</span>{' '}
                    <span style={{ color: '#c9d1d9' }}>{val ? `"${val}"` : '(vide)'}</span>
                  </div>
                )) : <div style={{ color: '#484f58' }}>Aucune donnée OCR</div>}
              </div>

              <details style={{ padding: 10, borderTop: '1px solid #21262d' }}>
                <summary style={{ color: '#8b949e', cursor: 'pointer' }}>GameState JSON</summary>
                <pre style={{ fontSize: 9, color: '#c9d1d9', background: '#0d1117', padding: 8, borderRadius: 4, overflow: 'auto', maxHeight: 250, marginTop: 4 }}>
                  {gameState ? JSON.stringify(gameState, null, 2) : 'null'}
                </pre>
              </details>
            </div>
          )}
        </div>
      </div>

      {/* ─── Source Picker Modal ─── */}
      {showSourcePicker && (
        <SourcePicker
          onSelect={handleSelectSource}
          onClose={() => setShowSourcePicker(false)}
        />
      )}
    </div>
  );
}
