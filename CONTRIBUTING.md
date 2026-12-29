# Helping

**Never send patient data**, not in an issue, not in a test, not by mail. Use public samples, or make a file with `js/test/samples.mjs`.

What helps most:

1. **A wrong picture, length, side or name.** Say what the file is and what another program shows.
2. **Files that do not open**, with their compression and maker.
3. **Firefox, iPhone and Android**: nobody has tested enough there.

## Working on it

The JavaScript side needs Node 21 or later for its tests. The rest needs Blood **0.0.25** exactly (the language still changes
between versions) and clang with wasm-ld. All commands are in [docs/BLOOD.md](docs/BLOOD.md#building).

- `core/` is the library and `view/` is what the viewer decides, both in Blood. They ask for no capabilities, and must stay that way.
- `js/src/` is the thin JavaScript layer. `js/dist/` is made by `sh build.sh`: never edit it by hand, and commit it with your change.
- A change to pixels, lengths, sides, sorting, names or de-identification needs a test that fails without it.
- Write from the standards, not from other programs' code. If something does come from elsewhere, say so in `docs/ORIGINS.md`.

By sending a change you agree that it is published under the MIT licence of this project.

Be kind. The maintainer may close talk that is not.
