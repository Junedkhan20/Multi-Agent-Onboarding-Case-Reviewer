import './zod-config'; // must stay first
import '@fontsource-variable/archivo/standard.css';
import '@fontsource/b612-mono/400.css';
import './index.css';
import { StyleProvider } from '@ant-design/cssinjs';
import { App as AntApp, ConfigProvider } from 'antd';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { pageTheme } from './theme';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* `layer` lets Tailwind utilities override Ant Design without !important. */}
    <StyleProvider layer>
      <ConfigProvider theme={pageTheme}>
        <AntApp>
          <App />
        </AntApp>
      </ConfigProvider>
    </StyleProvider>
  </StrictMode>,
);
