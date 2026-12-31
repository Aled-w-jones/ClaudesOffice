// What the arcade machine in the break room has on it. A game's own file is only fetched when you pick it, so one that is broken can't stop the rest.
// `load(again)` takes a number when it is another try, because browsers remember a file that wouldn't load.
// To add a game: write web/games/<id>.js, list it here, and give it a picture. Each letter in `art` is a colour from INKS in arcade.js.
const game = (id, name, blurb, art) => ({ id, name, blurb, art, load: again => import(`./${id}.js${again ? `?again=${again}` : ''}`) });

export default [
  game('snake', 'Snake', 'Eat, grow, and don’t bite yourself.', ['..........', '.ggggggg..', '.g.....g..', '.g.....g..', '.g..gggg..', '.g..g.....', '.g..ggwg..', '.g........', '......rr..', '......rr..']),
  game('invaders', 'Invaders', 'They come down in rows. Send them back.', ['..p....p..', '...p..p...', '..pppppp..', '.pp.pp.pp.', 'pppppppppp', 'p.p....p.p', '...pp.pp..', '..........', '....cc....', '..cccccc..']),
  game('climber', 'Pull the Plug', 'Up the ladders, over the drums, off with the copier.', ['rrrrrrrr..', '.....b.b..', '.....bbb..', '.oo..b.b..', 'oooo.bbb..', 'oooo.b.b..', '.oo..bbb..', '.....b.b..', '..rrrrrrrr', '..........']),
  game('blocks', 'Blocks', 'Fill a line and it goes.', ['....yy....', '....yy....', '..........', 'p.........', 'pp......cc', '.pgg..rrcc', 'oogggrr.cc', 'oooobbbbcc', '..........', '..........']),
  game('solitaire', 'Solitaire', 'The card game, on a quiet green table.', ['..wwwwwww.', '..wrwwwww.', '..wwwwwww.', '..wwrwrww.', '..wrrrrrw.', '..wwrrrww.', '..wwwrwww.', '..wwwwwww.', '..wwwwwrw.', '..wwwwwww.']),
  game('pinball', 'Pinball', 'One table, three balls, two flippers.', ['.cccccccc.', 'c...ww...c', 'c...ww...c', 'c.yy..yy.c', 'c.yy..yy.c', 'c........c', 'co......oc', 'c.oo..oo.c', 'c...oo...c', 'c........c']),
];
