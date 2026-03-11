import React, { useEffect, useState, useCallback, useRef } from 'react';
import { GameState, Card, Player } from './types';
import { initOCR, terminateOCR } from './detector/ocr';
import { buildGameState } from './detector/stateBuilder';

const SUIT_SYMBOL: Record<string, string> = {
  hearts: '\u2665', diamonds: '\u2666', clubs: '\u2663', spades: '\u2660', unknown: '?',
};
const SUIT_COLOR: Record<string, string> = {
  hearts: '#ff5252', diamonds: '#ff5252', clubs: '#fff', spades: '#fff', unknown: '#888',
};

function MiniCard({ card }: { card: Card }) {
  const color = SUIT_COLOR[card.suit] || '#888';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      width: 32, height: 44, borderRadius: 4,
      background: '#fff', border: '1px solid rgba(255,255,255,0.2)',
      color, fontSize: 11, fontWeight: 800, flexDirection: 'column',
      lineHeight: 1, fontFamily: "'Georgia', serif",
      boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
    }}>
      <span style={{ fontSize: 13 }}>{card.rank}</span>
      <span style={{ fontSize: 10, marginTop: -2 }}>{SUIT_SYMBOL[card.suit]}</span>
    </span>
  );
}

function PlayerChip({ player, isUser }: { player: Player; isUser: boolean }) {
  const folded = !player.hasCards;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6,
      opacity: folded ? 0.35 : 1,
      transition: 'opacity 0.3s',
    }}>
      <div style={{
        width: 8, height: 8, borderRadius: '50%',
        background: folded ? '#616161' : isUser ? '#4caf50' : '#90a4ae',
        boxShadow: folded ? 'none' : `0 0 6px ${isUser ? '#4caf5088' : '#90a4ae44'}`,
      }} />
      <div>
        <div style={{
          fontSize: 10, fontWeight: 600, lineHeight: 1.1,
          color: folded ? '#616161' : isUser ? '#81c784' : '#b0bec5',
        }}>
          {player.name}
          {folded && <span style={{ color: '#ef5350', fontSize: 9, marginLeft: 4 }}>FOLD</span>}
        </div>
        <div style={{
          fontSize: 13, fontWeight: 800, lineHeight: 1.1,
          color: folded ? '#616161' : isUser ? '#66bb6a' : '#eceff1',
        }}>
          {player.stack.toLocaleString('fr-FR')}
          {player.currentBet > 0 && (
            <span style={{ fontSize: 10, color: '#ffd54f', fontWeight: 600, marginLeft: 4 }}>
              ({player.currentBet.toLocaleString('fr-FR')})
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Overlay() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [ocrReady, setOcrReady] = useState(false);
  const processingRef = useRef(false);

  useEffect(() => {
    initOCR(2).then(() => setOcrReady(true));
    return () => { terminateOCR(); };
  }, []);

  const processFrame = useCallback(async (base64: string) => {
    if (processingRef.current || !ocrReady) return;
    processingRef.current = true;
    try { setGameState(await buildGameState(base64)); }
    catch (err) { console.error('Overlay error:', err); }
    processingRef.current = false;
  }, [ocrReady]);

  useEffect(() => {
    if (!window.electronAPI) return;
    window.electronAPI.onFrameUpdate(processFrame);
    return () => { window.electronAPI.removeFrameListener(); };
  }, [processFrame]);

  if (!gameState) {
    return (
      <div style={{
        padding: '10px 20px', background: 'rgba(13,17,23,0.88)',
        borderRadius: 12, color: '#484f58', fontSize: 12,
        fontFamily: "'Inter', system-ui, sans-serif",
        border: '1px solid rgba(255,255,255,0.06)',
        backdropFilter: 'blur(12px)',
      }}>
        En attente de détection...
      </div>
    );
  }

  const user = gameState.players.find(p => p.isUser);
  const opponents = gameState.players.filter(p => !p.isUser);

  return (
    <div style={{
      padding: '10px 16px', borderRadius: 12,
      background: 'rgba(13,17,23,0.92)',
      fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      display: 'flex', flexDirection: 'column', gap: 8,
      backdropFilter: 'blur(12px)',
      border: '1px solid rgba(255,255,255,0.06)',
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
    }}>

      {/* Row 1: Your cards + Community cards + Pot */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* Hole Cards */}
        <div style={{ display: 'flex', gap: 3 }}>
          {gameState.holeCards ? (
            <>
              <MiniCard card={gameState.holeCards[0]} />
              <MiniCard card={gameState.holeCards[1]} />
            </>
          ) : (
            <span style={{ color: '#484f58', fontSize: 12 }}>--</span>
          )}
        </div>

        {/* Separator */}
        {gameState.communityCards.length > 0 && (
          <div style={{ width: 1, height: 30, background: 'rgba(255,255,255,0.1)' }} />
        )}

        {/* Community */}
        {gameState.communityCards.length > 0 && (
          <div style={{ display: 'flex', gap: 3 }}>
            {gameState.communityCards.map((c, i) => <MiniCard key={i} card={c} />)}
          </div>
        )}

        {/* Pot */}
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div style={{ fontSize: 9, color: '#8b949e', textTransform: 'uppercase', letterSpacing: 1 }}>Pot</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#ffd54f', lineHeight: 1 }}>
            {gameState.pot.toLocaleString('fr-FR')}
          </div>
        </div>
      </div>

      {/* Row 2: All players */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        {user && <PlayerChip player={user} isUser />}
        <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.08)' }} />
        {opponents.map((opp, i) => (
          <PlayerChip key={i} player={opp} isUser={false} />
        ))}
      </div>
    </div>
  );
}
