import { api } from '../../shared/api.js';
import { el, modal, toast } from '../../shared/ui.js';

const PIECES = {
  wk: '\u2654', wq: '\u2655', wr: '\u2656', wb: '\u2657', wn: '\u2658', wp: '\u2659',
  bk: '\u265a', bq: '\u265b', br: '\u265c', bb: '\u265d', bn: '\u265e', bp: '\u265f',
};
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

export function openChess({ me, onClose }) {
  const content = el('div', { class: 'chess-shell stack' });
  let gameId = null;
  let active = true;
  let selected = null;
  let loadId = 0;
  const promotion = el('select', { class: 'input small', 'aria-label': 'Pawn promotion' },
    ...[['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']].map(([value, name]) => el('option', { value, text: name })));
  modal('Chess', content, { wide: true, onClose: () => { active = false; onClose(); } });

  async function perform(path, body = {}) {
    try { return await api(path, { method: 'POST', body }); }
    catch (error) { toast(error.message, 'error'); await refresh(); return null; }
  }

  async function renderList() {
    const request = ++loadId;
    try {
      const { games } = await api('/api/games/chess');
      if (!active || gameId !== null || request !== loadId) return;
      content.replaceChildren(
        el('button', { class: 'btn primary', type: 'button', text: 'New game', onclick: async () => {
          const result = await perform('/api/games/chess');
          if (result) { gameId = result.game.id; await refresh(); }
        } }),
        ...(games.length ? games.map((game) => el('div', { class: 'chess-game-row' },
          el('div', {}, el('strong', { text: `${game.whiteName} vs ${game.blackName || 'Waiting'}` }),
            el('small', { class: 'muted', text: game.status })),
          game.status === 'waiting' && game.whiteId !== me.id ? el('button', { class: 'btn small', type: 'button', text: 'Join', onclick: async () => {
            const result = await perform(`/api/games/chess/${game.id}/join`);
            if (result) { gameId = game.id; await refresh(); }
          } }) : null,
          el('button', { class: 'btn small', type: 'button', text: 'View', onclick: () => { gameId = game.id; selected = null; refresh(); } })))
          : [el('p', { class: 'muted', text: 'No games yet.' })]));
    } catch (error) { if (active) toast(error.message, 'error'); }
  }

  async function renderGame() {
    const id = gameId;
    const request = ++loadId;
    try {
      const { game } = await api(`/api/games/chess/${id}`);
      if (!active || gameId !== id || request !== loadId) return;
      const color = game.whiteId === me.id ? 'w' : game.blackId === me.id ? 'b' : null;
      const canMove = game.status === 'active' && game.turn === color;
      const squares = game.board.flat().map((piece, index) => ({
        square: `${String.fromCharCode(97 + index % 8)}${8 - Math.floor(index / 8)}`, piece,
      }));
      if (color === 'b') squares.reverse();
      const board = el('div', { class: 'chess-board', role: 'group', 'aria-label': 'Chess board' }, ...squares.map(({ square, piece }) => {
        const file = square.charCodeAt(0) - 97;
        const rank = Number(square[1]) - 1;
        const legal = selected && game.legalMoves.some((move) => move.from === selected && move.to === square);
        return el('button', {
          class: `chess-square ${(file + rank) % 2 ? 'light' : 'dark'}${selected === square ? ' selected' : ''}${legal ? ' legal' : ''}`,
          type: 'button', 'aria-label': `${square} ${piece ? `${piece.color === 'w' ? 'white' : 'black'} ${NAMES[piece.type]}` : 'empty'}`,
          onclick: async () => {
            if (!canMove) return;
            if (legal) {
              const from = selected;
              selected = null;
              const result = await perform(`/api/games/chess/${id}/move`, { from, to: square, promotion: promotion.value, revision: game.revision });
              if (result) await refresh();
            } else { selected = piece?.color === color ? square : null; await refresh(); }
          },
        }, piece ? PIECES[`${piece.color}${piece.type}`] : '');
      }));
      const player = color ? (color === 'w' ? 'White' : 'Black') : 'Spectating';
      const status = game.status === 'active' ? `${game.turn === 'w' ? 'White' : 'Black'} to move` : game.status === 'finished'
        ? `${game.result === 'draw' ? 'Draw' : `${game.result} wins`} (${game.reason})` : game.status;
      content.replaceChildren(
        el('div', { class: 'row chess-heading' }, el('button', { class: 'btn small', type: 'button', text: 'Back', onclick: () => { gameId = null; selected = null; refresh(); } }),
          el('strong', { text: `${game.whiteName} vs ${game.blackName || 'Waiting'}` })),
        el('p', { class: 'muted', text: `${player} | ${status}` }), board,
        el('div', { class: 'row' }, promotion,
          game.status === 'waiting' && color === 'w' ? el('button', { class: 'btn small', type: 'button', text: 'Cancel game', onclick: async () => { await perform(`/api/games/chess/${id}/end`); await refresh(); } }) : null,
          game.status === 'waiting' && !color ? el('button', { class: 'btn primary small', type: 'button', text: 'Join game', onclick: async () => { await perform(`/api/games/chess/${id}/join`); await refresh(); } }) : null,
          game.status === 'active' && color ? el('button', { class: 'btn danger small', type: 'button', text: 'Resign', onclick: async () => {
            if (window.confirm('Resign this game?')) { await perform(`/api/games/chess/${id}/end`); await refresh(); }
          } }) : null));
    } catch (error) { if (active) toast(error.message, 'error'); }
  }

  async function refresh() { if (active) await (gameId === null ? renderList() : renderGame()); }
  refresh();
  return { refresh };
}