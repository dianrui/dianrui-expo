import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';

// This file is web-only and used to configure the root HTML for every
// web page during static rendering.
// The contents of this function only run in Node.js environments and
// do not have access to the DOM or browser APIs.
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="theme-color" content="#f9fafb" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />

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
 * 手机 Web 专项：
 * - -webkit-tap-highlight-color: 去掉安卓 Chrome 点击时的蓝色方块闪烁；
 * - overscroll-behavior: 阻止滚动到底后的整页橡皮筋/下拉刷新（页面自己接管刷新）；
 * - 100dvh 让地址栏收起时高度跟着变，避免 100vh 造成的底部空白。
 */
html,
body,
#root {
  -webkit-tap-highlight-color: transparent;
  overscroll-behavior-y: contain;
}
body {
  min-height: 100dvh;
}
/*
 * The document never scrolls on web: body is pinned to overflow:hidden by
 * ScrollViewStyleReset and every page scrolls inside its own React Native
 * ScrollView. Overlays (Select, Dialog, Sheet, Popover) still lock body scroll
 * through @tamagui/remove-scroll, which writes scrollbar-gutter: stable onto
 * <html> while open. That reserves a scrollbar-sized strip (~15px) on the right
 * edge for as long as the overlay is open, so opening a dropdown shifted the
 * whole page and left a visible margin on the right. Keep the document opted
 * out of scrollbar-gutter so locking scroll cannot reflow the page.
 */
html {
  scrollbar-gutter: auto !important;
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
