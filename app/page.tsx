import React from 'react';
import { GameShell } from '@/components/organisms/GameShell';

export const dynamic = 'force-static';

export default function HomePage() {
  return React.createElement(GameShell, null);
}
