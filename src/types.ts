export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades' | 'unknown';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A' | 'unknown';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export interface Player {
  name: string;
  stack: number;
  currentBet: number;
  isUser: boolean;
  position: 'bottom' | 'left' | 'right' | 'top';
  hasCards: boolean;
}

export interface GameState {
  holeCards: [Card, Card] | null;
  communityCards: Card[];
  pot: number;
  players: Player[];
  dealerPosition: 'bottom' | 'left' | 'right' | 'top' | null;
  availableActions: string[];
  rawOCRDebug: Record<string, string>;
}

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}
