import { PageHeading } from '../components/OperationsUI';
import React, { useState, useEffect } from 'react';
import { runAllBusinessLogicTests, TestCaseResult } from '../utils/testRunner';

export const AutomatedTestsPage: React.FC = () => {
  const [testResults, setTestResults] = useState<TestCaseResult[]>([]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    executeTests();
  }, []);

  const executeTests = () => {
    setRunning(true);
    setTimeout(() => {
      const results = runAllBusinessLogicTests();
      setTestResults(results);
      setRunning(false);
    }, 200);
  };

  const total = testResults.length;
  const passedCount = testResults.filter((t) => t.passed).length;
  const failedCount = total - passedCount;

  return (
    <div className="directory-page">
      <PageHeading
        title="System checks"
        detail={
          <span className="tabular-nums">
            {total} checks · {passedCount} passed · {failedCount} failed
          </span>
        }
        actions={
          <button
            type="button"
            onClick={executeTests}
            disabled={running}
            className="action action-primary"
          >
            {running ? 'Running...' : `Re-run ${total || 14} checks`}
          </button>
        }
      />

      <ul
        className="register-list"
        style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}
      >
        {testResults.map((t, idx) => (
          <li key={t.id} className="register-row">
            <span className="register-row-id">{String(idx + 1).padStart(2, '0')}</span>
            <div className="register-row-main">
              <strong className="register-row-title">{t.name}</strong>
              <p className="register-row-meta">{t.description}</p>
              {t.expected && (
                <p className="register-row-meta tabular-nums">
                  Expected: {t.expected} · Observed: {t.actual}
                </p>
              )}
              {t.error && <p className="field-error">{t.error}</p>}
            </div>
            <div className="register-row-aside">
              <span
                className={
                  t.passed
                    ? 'text-[12px] font-bold text-[var(--color-ink)]'
                    : 'text-[12px] font-bold text-[var(--color-stamp-red)]'
                }
              >
                {t.passed ? 'PASS' : 'FAIL'}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
