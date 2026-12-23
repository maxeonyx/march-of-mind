# March of Mind

The rules the game stands on:

- **All the learning is real, and nobody helps it.** The hand's reward model sees where its fingertips are and which of two hands you pressed. Nothing in the code knows what holding is, or that a hand can hover in front of the ball. `lift.js` finds out whether a ball comes up by moving the hand and letting the ball do what it does (`ball.js`).
- **The picture never lies.** What is drawn is what collides. From the front a hovering hand and a holding one can look the same, and the shadow and a turn of the view tell them apart.
- **The page explains nothing.** It has a few plain captions, each true and sourced in the README, and no score, lesson or forecast.

`game/`:

- `main.js` puts the parts in order and keeps your place. `stage.js` is the keys, the finger and the view it turns. `calendar.js` is the date, which becomes a clock.
- `boards.js` is 1958 to 2016, with its two learners in `machines.js`. `hands.js` is the teaching, with its learner in `learn.js`. `field.js` is all the hands at once.
- `hand.js` is how a hand is made and closes, `lift.js` how it moves. `view.js` draws, in WebGL 2. `sound.js` makes the sounds.

`npm test` teaches hands by machine, with teachers who mind different things, and checks what they learn. It takes most of a minute. `npm run test:page` plays the real page by touch in an Edge or Chrome that listens at `127.0.0.1:9226` (or at `EDGE=http://…`), and takes three. Run both before you push a change to the game, and look at it on a phone's screen and a laptop's.

To publish, copy `game/` over `src/march-of-mind/` in [maxeonyx/website](https://github.com/maxeonyx/website), branch `master`. `old-address/` is what is served at maxeonyx.github.io/march-of-mind, and only leads to the new address.
