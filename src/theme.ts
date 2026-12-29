import type { GlobalThemeOverrides } from "naive-ui";

// 和style.css中的变量保持一致（参考macOS浅色、深色外观的系统颜色）
const darkColors = {
  accent: "#0a84ff",
  accentHover: "#3a9bff",
  accentPressed: "#0a6fd6",
  common: {
    successColor: "#30d158",
    warningColor: "#ff9f0a",
    errorColor: "#ff453a",
    bodyColor: "#1e1e1e",
    cardColor: "#2a2a2c",
    modalColor: "#2a2a2c",
    popoverColor: "#38383a",
    inputColor: "rgba(255, 255, 255, 0.07)",
  },
};
const lightColors = {
  accent: "#0071e3",
  accentHover: "#2b8cf0",
  accentPressed: "#0060c2",
  common: {
    successColor: "#28a745",
    warningColor: "#f08c00",
    errorColor: "#e0342b",
  },
};

/**
 * 组件库的主题
 */
export const getThemeOverrides = (dark: boolean): GlobalThemeOverrides => {
  const { accent, accentHover, accentPressed, common } = dark ? darkColors : lightColors;
  return {
    common: {
      ...common,
      fontFamily: "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', 'Microsoft YaHei', sans-serif",
      fontSize: "13px",
      fontSizeSmall: "13px",
      fontSizeMedium: "13px",
      fontSizeLarge: "14px",
      heightTiny: "22px",
      heightSmall: "28px",
      heightMedium: "30px",
      borderRadius: "6px",
      borderRadiusSmall: "5px",
      primaryColor: accent,
      primaryColorHover: accentHover,
      primaryColorPressed: accentPressed,
      primaryColorSuppl: accent,
      infoColor: accent,
      infoColorHover: accentHover,
      infoColorPressed: accentPressed,
      infoColorSuppl: accent,
    },
    Button: {
      textColorPrimary: "#fff",
      textColorHoverPrimary: "#fff",
      textColorPressedPrimary: "#fff",
      textColorFocusPrimary: "#fff",
      textColorDisabledPrimary: "#fff",
      textColorError: "#fff",
      textColorHoverError: "#fff",
      textColorPressedError: "#fff",
      textColorFocusError: "#fff",
    },
    Radio: { buttonColorActive: accent, buttonTextColorActive: "#fff" },
    Dialog: { borderRadius: "12px", titleFontSize: "15px" },
    Card: { actionColor: "transparent", borderRadius: "12px", titleFontSizeMedium: "15px" },
    Message: { borderRadius: "10px" },
  };
};
