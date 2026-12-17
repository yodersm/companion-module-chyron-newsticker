# companion-module-chyron-newsticker

Controls a Chyron NewsTicker from Bitfocus Companion. See [HELP.md](./companion/HELP.md) for use and [LICENSE](./LICENSE).

NewsTicker has no control API, so this module sends the same requests as its Broadcast web page. They are all in [src/protocol.js](./src/protocol.js).

## Development

- `yarn install`
- `yarn test` runs the tests against a mock NewsTicker, not a real one
- `yarn package` builds a `.tgz` that can be imported in Companion
