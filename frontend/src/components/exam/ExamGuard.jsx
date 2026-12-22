import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useExamSession } from '../../lib/exam/store';

/** Pendant une épreuve, toute autre page (SeNia, Bibliothèque, autres cahiers) ramène à la copie. */
const ExamGuard = () => {
  const session = useExamSession();
  const { pathname } = useLocation();
  if (!session) return null;
  const copy = `/notebook/${session.notebookId}`;
  return pathname === copy || pathname.startsWith(`${copy}/`) ? null : <Navigate to={copy} replace />;
};

export default ExamGuard;
