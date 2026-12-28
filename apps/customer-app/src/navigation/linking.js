import { Platform } from 'react-native';

// On web, URLs are like http://localhost:8081/menu.
// On Android/iOS, deep links use our custom scheme: savimane://menu
const webPrefix =
  typeof window !== 'undefined' && window.location
    ? `${window.location.origin}/`
    : 'http://localhost:8081/';

const prefix = Platform.OS === 'web' ? webPrefix : 'savimane://';

const linking = {
  prefixes: [prefix, 'savimane://'],
  config: {
    screens: {
      Splash: '',
      Login: 'login',
      OtpVerification: 'verify-otp',
      Main: {
        screens: {
          HomeTab: 'home',
          MenuTab: 'menu',
          PlansTab: 'plans',
          ProfileTab: 'profile',
        },
      },
      FoodDetail: 'food/:foodId',
      PlanDetail: 'plan/:planId',
      EditProfile: 'edit-profile',
      Support: 'support',
    },
  },
};

export default linking;
