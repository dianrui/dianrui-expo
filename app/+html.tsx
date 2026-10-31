import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';

// This file is web-only and used to configure the root HTML for every
// web page during static rendering.
// The contents of this function only run in Node.js environments and
// do not have access to the DOM or browser APIs.
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />

        {/*
          Disable body scrolling on web. This makes ScrollView components work closer to how they do on native.
          However, body scrolling is often nice to have for mobile web. If you want to enable it, remove this line.
        */}
        <ScrollViewStyleReset />

        {/* Using raw CSS styles as an escape-hatch to ensure the background color never flickers in dark-mode. */}
        <style dangerouslySetInnerHTML={{ __html: responsiveBackground }} />
        {/* Add any additional <head> elements that you want globally available on web... */}
      </head>
      <body>{children}</body>
    </html>
  );
}

const responsiveBackground = `
html, body, #root {
  font-family: Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold, system-ui, -apple-system, sans-serif;
}
body {
  background-color: #f9fafb;
  margin: 0;
}
a {
  color: inherit;
  text-decoration: none;
}
/*
 * Webkit keeps painting its UA focus ring with outline-style: auto, which
 * ignores outline-width: 0. Styled text fields therefore showed a second,
 * black border inside their own border. Fields signal focus with borderColor
 * instead, so drop the UA ring entirely.
 */
input:focus,
input:focus-visible,
textarea:focus,
textarea:focus-visible {
  outline: none;
}
@media (prefers-color-scheme: dark) {
  body {
    background-color: #0c111d;
  }
}`;
