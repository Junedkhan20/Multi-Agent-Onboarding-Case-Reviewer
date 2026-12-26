import { theme, type ThemeConfig } from 'antd';

const shared = {
  fontFamily: "'Archivo Variable', 'Segoe UI', sans-serif",
  fontFamilyCode: "'B612 Mono', Consolas, monospace",
  fontSize: 15,
  borderRadius: 5,
};

/** Pages. The values match the Tailwind tokens in index.css. */
export const pageTheme: ThemeConfig = {
  token: {
    ...shared,
    colorPrimary: '#6f1a3b',
    colorLink: '#1f6f7a',
    colorSuccess: '#1b6b45',
    colorWarning: '#7d4e00',
    colorError: '#a3231f',
    colorInfo: '#1f6f7a',
    colorErrorBg: '#f8dfdc',
    colorWarningBg: '#f8e9c9',
    colorInfoBg: '#dcebec',
    colorText: '#1b2430',
    colorTextSecondary: '#52606b',
    colorTextDescription: '#52606b',
    colorTextPlaceholder: '#6b7882',
    colorBorder: '#a9bab8',
    colorBorderSecondary: '#c9d6d4',
    colorBgBase: '#fbfdfc',
    controlHeight: 36,
  },
  components: { Form: { itemMarginBottom: 14, verticalLabelPadding: '0 0 4px' } },
};

/** The burgundy cover: dark surfaces with foil accents. */
export const coverTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    ...shared,
    colorPrimary: '#e6c892',
    colorTextLightSolid: '#360a1d',
    colorBgBase: '#4a1029',
    colorBgContainer: '#360a1d',
    colorBorder: '#8a4763',
    colorText: '#f7eaef',
    colorTextPlaceholder: '#d9b3c2',
  },
  components: {
    Segmented: { trackBg: '#360a1d', itemColor: '#f7eaef', itemSelectedBg: '#e6c892', itemSelectedColor: '#360a1d' },
    Button: { primaryColor: '#360a1d' },
  },
};
