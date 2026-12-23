// Runs after Jest's test framework loads. CI machines are slower than a laptop: give waitFor/findBy up to
// 5 s (default 1 s), so a screen that loads a little slowly doesn't fail a test that would pass.
require('@testing-library/react-native').configure({ asyncUtilTimeout: 5000 });
