'use client';

import { useEffect, useState } from 'react';

export default function useMapViewport(initialWhole) {
  const [viewport, setViewport] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [wholeArea, setWholeArea] = useState(Boolean(initialWhole));

  useEffect(() => {
    if (wholeArea) return;
    const timer = setTimeout(() => setBounds(viewport), 350);
    return () => clearTimeout(timer);
  }, [viewport, wholeArea]);

  return { viewport, setViewport, bounds, setBounds, wholeArea, setWholeArea };
}
