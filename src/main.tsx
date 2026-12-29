import { createRoot } from 'react-dom/client';
import { AiConnect } from '@tensorpass/aiconnect';
import { AiConnectProvider } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import { App } from './ui/App.tsx';
import './ui/app.css';

// The visitor's own AI, through AI Wallet or an account they sign in to on the page. The scripted runs use a client
// of their own (bench/scriptedWallet.ts).
const client = new AiConnect();

createRoot(document.getElementById('root')!).render(
  <AiConnectProvider client={client} locale="en">
    <App />
  </AiConnectProvider>,
);
