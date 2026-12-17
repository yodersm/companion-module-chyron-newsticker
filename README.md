# companion-module-chyron-newsticker

Controls a Chyron NewsTicker from Bitfocus Companion. See [HELP.md](./companion/HELP.md) for use and [LICENSE](./LICENSE).

NewsTicker's [documented automation](https://help.chyron.com/hc/en-us/articles/23329828522900-05-Broadcast-Automation) uses serial connections or contact closures. To work over the network, this module sends the same HTTP requests as the Broadcast web page. They are all in [src/protocol.js](./src/protocol.js).

## Development

- `yarn install`
- `yarn test` runs the tests against a mock NewsTicker, not a real one
- `yarn package` builds a `.tgz` that can be imported in Companion
