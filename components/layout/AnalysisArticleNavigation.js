'use client';

import { createContext, useContext, useLayoutEffect, useState } from 'react';

export const AnalysisArticleNavigationContext = createContext({});

export function AnalysisArticleNavigationProvider({ children }) {
  const [analysisArticlePath, setAnalysisArticlePath] = useState(null);

  return (
    <AnalysisArticleNavigationContext.Provider value={{ analysisArticlePath, setAnalysisArticlePath }}>
      {children}
    </AnalysisArticleNavigationContext.Provider>
  );
}

export function useRegisterAnalysisArticlePath(pathname) {
  const { setAnalysisArticlePath } = useContext(AnalysisArticleNavigationContext);

  useLayoutEffect(() => {
    if (!pathname || !setAnalysisArticlePath) return;

    setAnalysisArticlePath(pathname);
    return () => {
      setAnalysisArticlePath((currentPath) => currentPath === pathname ? null : currentPath);
    };
  }, [pathname, setAnalysisArticlePath]);
}
