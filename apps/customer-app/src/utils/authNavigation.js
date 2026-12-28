import { getPostLoginTabName } from './authHelpers';

/**
 * Resets the navigation stack to Main -> target Tab after a successful login.
 * Using reset() removes Splash, Login and OtpVerification from the back stack,
 * so pressing Android Back never returns to an already-used OTP screen.
 */
export function resetToPostLogin(navigation, returnTo) {
  const targetTab = getPostLoginTabName(returnTo);
  navigation.reset({
    index: 0,
    routes: [
      {
        name: 'Main',
        state: {
          routes: [{ name: targetTab }],
        },
      },
    ],
  });
}
