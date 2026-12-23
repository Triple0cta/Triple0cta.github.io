/**
 * The coffee-table chess puzzles: a small 2D board in a panel. White always
 * moves. Each puzzle follows a set line of moves and replies (white's are the
 * only ones that force mate in time), then accepts any mate. No castling or en passant (the
 * puzzles never need them); pawns promote to queens.
 */

export const PUZZLES = [
  { title: 'Mate in two', hint: 'The back rank is guarded only once.', fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4', line: ['b3b8', 'd7b8'] },
  { title: 'Mate in two', hint: 'The black king has nowhere to run.', fen: '2kr3r/pp1n1ppp/2p5/8/5B2/5Q2/4BPPP/6K1', line: ['f3c6', 'b7c6'] },
  { title: 'Mate in three', hint: 'A knight can finish what a queen starts.', fen: 'r4rk1/5Npp/8/3Q4/8/8/6PP/6K1', line: ['f7h6', 'g8h8', 'd5g8', 'f8g8'] },
  { title: 'Mate in three', hint: 'Pull the king into the open.', fen: 'rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR', line: ['d3d8', 'e8d8', 'd2g5', 'd8c7'] },
  { title: 'Mate in two', hint: 'No check needed. Leave black without a good move.', fen: 'kbK5/pp6/1P6/8/8/8/8/R7', line: ['a1a6', 'b7a6'] },
];

const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
// Outline glyphs for white, filled for black; FE0E keeps them from turning into emoji.
const GLYPHS = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STEPS = {
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
  b: DIAGONAL, r: STRAIGHT, q: [...DIAGONAL, ...STRAIGHT], k: [...DIAGONAL, ...STRAIGHT],
};

const isWhite = piece => piece === piece.toUpperCase();
/** Square index 0..63, a8 first (FEN order), to its name such as "e4". */
export const squareName = index => `${'abcdefgh'[index % 8]}${8 - Math.floor(index / 8)}`;
const squareIndex = name => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);

/** The board part of a FEN as 64 entries: a piece letter or ''. */
export function parseFen(fen) {
  const board = [];
  for (const char of fen.split(' ')[0].replace(/\//g, '')) {
    if (/\d/.test(char)) board.push(...Array(Number(char)).fill(''));
    else board.push(char);
  }
  if (board.length !== 64) throw new Error(`bad FEN: ${fen}`);
  return board;
}

/** Where the piece on `from` could go, ignoring whether its own king is left in check. */
function reach(board, from) {
  const piece = board[from];
  const type = piece.toLowerCase();
  const white = isWhite(piece);
  const row = Math.floor(from / 8);
  const column = from % 8;
  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const targets = [];
  if (type === 'p') {
    const ahead = white ? -1 : 1;
    if (inside(row + ahead, column) && !board[(row + ahead) * 8 + column]) {
      targets.push((row + ahead) * 8 + column);
      const home = white ? 6 : 1;
      if (row === home && !board[(row + 2 * ahead) * 8 + column]) targets.push((row + 2 * ahead) * 8 + column);
    }
    for (const side of [-1, 1]) {
      if (!inside(row + ahead, column + side)) continue;
      const target = board[(row + ahead) * 8 + column + side];
      if (target && isWhite(target) !== white) targets.push((row + ahead) * 8 + column + side);
    }
    return targets;
  }
  const slides = type === 'b' || type === 'r' || type === 'q';
  for (const [dr, dc] of STEPS[type]) {
    let r = row + dr;
    let c = column + dc;
    while (inside(r, c)) {
      const target = board[r * 8 + c];
      if (target && isWhite(target) === white) break;
      targets.push(r * 8 + c);
      if (target || !slides) break;
      r += dr;
      c += dc;
    }
  }
  return targets;
}

export function play(board, from, to) {
  const next = board.slice();
  next[to] = next[from];
  next[from] = '';
  if (next[to] === 'P' && to < 8) next[to] = 'Q';
  if (next[to] === 'p' && to >= 56) next[to] = 'q';
  return next;
}

export function inCheck(board, white) {
  const king = board.indexOf(white ? 'K' : 'k');
  return board.some((piece, index) => piece && isWhite(piece) !== white && reach(board, index).includes(king));
}

/** Every legal move for one side, as { from, to } square indexes. */
export function legalMoves(board, white) {
  const moves = [];
  board.forEach((piece, from) => {
    if (!piece || isWhite(piece) !== white) return;
    for (const to of reach(board, from)) if (!inCheck(play(board, from, to), white)) moves.push({ from, to });
  });
  return moves;
}

export const isMate = (board, white) => inCheck(board, white) && legalMoves(board, white).length === 0;
const isLegal = (board, from, to) => legalMoves(board, isWhite(board[from] || 'x')).some(move => move.from === from && move.to === to);
const moveName = (from, to) => squareName(from) + squareName(to);

/**
 * Draws the puzzle board into `root` (an element inside an open panel).
 * Click or tap a piece then a square, drag it, or use the arrow keys with
 * Enter or Space. `onSolved` runs the first time any puzzle is solved.
 */
export function mountChess(root, { onSolved = () => {} } = {}) {
  let puzzleIndex = 0;
  let board;
  let step;
  let solved;
  let selected = null;
  let focusIndex = squareIndex('e2');
  let busy = false;

  root.innerHTML = `<div class="chess">
    <div class="chess-head"><strong class="chess-title"></strong><span class="chess-count"></span></div>
    <div class="chess-board" role="grid" aria-label="Chess board, white to move. Arrow keys move between squares; Enter or Space picks up a piece and puts it down."></div>
    <p class="chess-status" role="status" aria-live="polite"></p>
    <div class="dialog-actions"><button type="button" class="button" data-chess="reset">↺ Try again</button><button type="button" class="button primary" data-chess="next">Next puzzle →</button></div>
  </div>`;
  const grid = root.querySelector('.chess-board');
  const status = root.querySelector('.chess-status');
  const say = (text, tone = '') => { status.textContent = text; status.dataset.tone = tone; };

  // 8 rows of 8 squares, a8 top left, white at the bottom.
  const squares = [];
  for (let row = 0; row < 8; row += 1) {
    const line = document.createElement('div');
    line.setAttribute('role', 'row');
    line.className = 'chess-row';
    for (let column = 0; column < 8; column += 1) {
      const index = row * 8 + column;
      const square = document.createElement('button');
      square.type = 'button';
      square.setAttribute('role', 'gridcell');
      square.className = `chess-square ${(row + column) % 2 ? 'is-dark' : 'is-light'}`;
      square.dataset.index = index;
      line.append(square);
      squares.push(square);
    }
    grid.append(line);
  }

  function draw() {
    squares.forEach((square, index) => {
      const piece = board[index];
      square.textContent = piece ? `${GLYPHS[piece]}︎` : '';
      square.classList.toggle('is-white', Boolean(piece) && isWhite(piece));
      square.classList.toggle('is-black', Boolean(piece) && !isWhite(piece));
      square.classList.toggle('is-selected', index === selected);
      const targets = selected === null ? [] : legalMoves(board, true).filter(move => move.from === selected).map(move => move.to);
      square.classList.toggle('is-target', targets.includes(index));
      square.tabIndex = index === focusIndex ? 0 : -1;
      const name = piece ? `${isWhite(piece) ? 'white' : 'black'} ${NAMES[piece.toLowerCase()]}` : 'empty';
      square.setAttribute('aria-label', `${squareName(index)}, ${name}${index === selected ? ', picked up' : ''}`);
    });
  }

  function load(index) {
    puzzleIndex = (index + PUZZLES.length) % PUZZLES.length;
    const puzzle = PUZZLES[puzzleIndex];
    board = parseFen(puzzle.fen);
    step = 0;
    solved = false;
    selected = null;
    busy = false;
    root.querySelector('.chess-title').textContent = puzzle.title;
    root.querySelector('.chess-count').textContent = `Puzzle ${puzzleIndex + 1} of ${PUZZLES.length}`;
    say(`White to move. ${puzzle.hint}`);
    draw();
  }

  function attempt(from, to) {
    selected = null;
    const puzzle = PUZZLES[puzzleIndex];
    if (solved || busy) return draw();
    if (!isLegal(board, from, to)) { say('That move isn\'t allowed. Try another.', 'wrong'); return draw(); }
    const line = puzzle.line || [];
    if (step < line.length) {
      if (moveName(from, to) !== line[step]) { say('Not quite. Try another idea.', 'wrong'); return draw(); }
      board = play(board, from, to);
      draw();
      busy = true;
      const reply = line[step + 1];
      setTimeout(() => {
        board = play(board, squareIndex(reply.slice(0, 2)), squareIndex(reply.slice(2)));
        step += 2;
        busy = false;
        say(`Good. Black replies ${reply.slice(0, 2)} to ${reply.slice(2)}. ${step < line.length ? 'Keep going.' : 'Now finish it.'}`);
        draw();
      }, 600);
      return;
    }
    const after = play(board, from, to);
    if (isMate(after, false)) {
      board = after;
      solved = true;
      say('Checkmate! ✓ Well played.', 'right');
      onSolved();
      return draw();
    }
    board = after;
    busy = true;
    say('Close, but that isn\'t mate. Try again.', 'wrong');
    draw();
    setTimeout(() => { load(puzzleIndex); say('Not mate. The board is reset: try again.', 'wrong'); }, 900);
  }

  function choose(index) {
    focusIndex = index;
    const piece = board[index];
    if (selected !== null && selected !== index && !(piece && isWhite(piece))) return attempt(selected, index);
    selected = piece && isWhite(piece) && selected !== index ? index : null;
    draw();
  }

  // Pointer: a press that moves becomes a drag, a still press is a click.
  let drag = null;
  grid.addEventListener('pointerdown', event => {
    const square = event.target.closest('.chess-square');
    if (!square || busy || solved) return;
    const index = Number(square.dataset.index);
    if (!board[index] || !isWhite(board[index])) return;
    drag = { from: index, x: event.clientX, y: event.clientY, ghost: null };
  });
  grid.addEventListener('pointermove', event => {
    if (!drag) return;
    if (!drag.ghost && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    if (!drag.ghost) {
      grid.setPointerCapture(event.pointerId);
      drag.ghost = document.createElement('span');
      drag.ghost.className = 'chess-ghost is-white';
      drag.ghost.textContent = squares[drag.from].textContent;
      drag.ghost.setAttribute('aria-hidden', 'true');
      grid.append(drag.ghost);
      selected = drag.from;
      draw();
    }
    const bounds = grid.getBoundingClientRect();
    drag.ghost.style.transform = `translate(${event.clientX - bounds.left}px, ${event.clientY - bounds.top}px) translate(-50%, -50%)`;
  });
  grid.addEventListener('pointerup', event => {
    if (!drag?.ghost) { drag = null; return; }
    const { from, ghost } = drag;
    drag = null;
    ghost.remove();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.chess-square');
    if (target && grid.contains(target) && Number(target.dataset.index) !== from) {
      focusIndex = Number(target.dataset.index);
      attempt(from, focusIndex);
    } else { selected = null; draw(); }
    // The click that follows a drag must not pick the piece up again.
    grid.addEventListener('click', stop => stop.stopPropagation(), { capture: true, once: true });
  });
  grid.addEventListener('pointercancel', () => { drag?.ghost?.remove(); drag = null; });
  grid.addEventListener('click', event => {
    const square = event.target.closest('.chess-square');
    if (square) choose(Number(square.dataset.index));
  });
  grid.addEventListener('keydown', event => {
    const moves = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const column = focusIndex % 8;
    if ((event.key === 'ArrowLeft' && column === 0) || (event.key === 'ArrowRight' && column === 7)) return;
    const next = focusIndex + moves[event.key];
    if (next < 0 || next > 63) return;
    focusIndex = next;
    draw();
    squares[focusIndex].focus();
  });
  root.querySelector('[data-chess="reset"]').addEventListener('click', () => load(puzzleIndex));
  root.querySelector('[data-chess="next"]').addEventListener('click', () => load(puzzleIndex + 1));

  load(0);
  return { load };
}
