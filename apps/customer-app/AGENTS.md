# Customer App Rules

- **JavaScript ONLY**: Never create `.ts` or `.tsx` files. Use `.js` and `.jsx` only. Do not run `tsc`.
- **Navigation**: Use **React Navigation** (`@react-navigation/native`, `bottom-tabs`, `native-stack`) as specified by the project owner. Do not migrate to Expo Router.
- **Styling**: Use NativeWind v4 (`className`) and shared theme colors in `src/theme/colors.js`.
- **State & Data**: Zustand (with AsyncStorage persistence) for client state, TanStack Query for async data fetching. Stage 1 uses sample data services in `src/services/` — never pretend backend or payments work.
- **Dietary safety**: Never render food items whose `diet` or `cuisine` do not match the active user preference unless the user explicitly switches preference.
- **Commands**: Run `npx expo install <pkg>` for native/Expo SDK packages. Run `npx expo-doctor` and `npm test` (`node --test src/__tests__/*.test.js`) after changes. Never run bare `node --test` — Node auto-discovers and executes `scripts/ui-smoke-test.js`, which requires a running Metro server and Chrome.
