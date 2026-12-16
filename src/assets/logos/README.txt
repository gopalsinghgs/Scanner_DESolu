Drop the two logo images from the MAX Hospital web project here:

  max_logo.png            full "MAX" wordmark        (about 180 x 55 px, transparent)
  max-browser-icon.png    square app / browser icon   (40 x 40 px)

Then open src/config/authConfig.js and enable:

  import LOGO_SRC    from '../assets/logos/max_logo.png';
  import APP_ICON_SRC from '../assets/logos/max-browser-icon.png';
  ...
  LOGO: LOGO_SRC,
  APP_ICON: APP_ICON_SRC,

Until then, LoginScreen renders a styled text fallback logo, so the app runs
with or without the images.
