import {RoomStateProvider} from '@sqlrooms/room-store';
import {ThemeProvider} from '@sqlrooms/ui';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {THEME} from './palette';
import {roomStore} from './store';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider defaultTheme={THEME} storageKey="chanelroad-theme">
      <RoomStateProvider roomStore={roomStore}>
        <App />
      </RoomStateProvider>
    </ThemeProvider>
  </StrictMode>,
);
