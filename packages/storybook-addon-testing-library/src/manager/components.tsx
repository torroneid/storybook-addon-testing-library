import React, { useState } from 'react';
import { keyframes, styled } from 'storybook/theming/emotion';

import type { CodeFrame, ErrorInfo, ErrorOrigin, StackFrame, TestStatus } from '../shared/types.ts';
import { showSnapshot } from './store.ts';
import { errorReport } from './errorReport.ts';

const spin = keyframes({ from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } });

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Runs the last failed test again and stops in DevTools; registered in manager.tsx */
export const DEBUG_SHORTCUT = ['alt', 'shift', 'D'];
export const DEBUG_SHORTCUT_TEXT = isMac ? '⌥⇧D' : 'Alt+Shift+D';

export const Button = styled.button<{ primary?: boolean }>(({ theme, primary }) => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 8px',
  borderRadius: 4,
  border: `1px solid ${primary ? theme.color.secondary : theme.appBorderColor}`,
  background: primary ? theme.color.secondary : 'transparent',
  color: primary ? theme.color.lightest : theme.color.defaultText,
  fontSize: theme.typography.size.s1,
  fontWeight: theme.typography.weight.bold,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  '&:disabled': { opacity: 0.5, cursor: 'not-allowed' },
  '&:hover:not(:disabled)': { borderColor: theme.color.secondary },
}));

export const IconButton = styled.button(({ theme }) => ({
  border: 'none',
  background: 'transparent',
  color: theme.textMutedColor,
  cursor: 'pointer',
  padding: '2px 6px',
  borderRadius: 4,
  fontSize: theme.typography.size.s2,
  lineHeight: 1,
  '&:hover:not(:disabled)': { color: theme.color.secondary, background: theme.background.hoverable },
  '&:disabled': { opacity: 0.4, cursor: 'not-allowed' },
}));

export const Spinner = styled.span(({ theme }) => ({
  display: 'inline-block',
  width: 10,
  height: 10,
  borderRadius: '50%',
  border: `2px solid ${theme.appBorderColor}`,
  borderTopColor: theme.color.secondary,
  animation: `${spin} 0.8s linear infinite`,
}));

const Dot = styled.span<{ color: string }>(({ color }) => ({
  display: 'inline-block',
  width: 10,
  height: 10,
  borderRadius: '50%',
  background: color,
  flexShrink: 0,
}));

export const StatusIcon = ({ status, waiting }: { status?: TestStatus; waiting?: boolean }) => {
  if (waiting) {
    return <Spinner aria-label="Running" />;
  }
  switch (status) {
    case 'passed':
      return <Dot color="#66BF3C" aria-label="Passed" title="Passed" />;
    case 'failed':
      return <Dot color="#FF4400" aria-label="Failed" title="Failed" />;
    case 'skipped':
      return <Dot color="#FFAE00" aria-label="Skipped" title="Skipped" />;
    default:
      return <Dot color="#C9CCCF" aria-label="Not run" title="Not run" />;
  }
};

const Pre = styled.pre(({ theme }) => ({
  margin: '4px 0',
  padding: 8,
  borderRadius: 4,
  background: theme.background.warning,
  color: theme.color.darkest,
  fontSize: theme.typography.size.s1,
  fontFamily: theme.typography.fonts.mono,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  maxHeight: 400,
  overflow: 'auto',
}));

const ORIGINS: Record<ErrorOrigin, string> = {
  assertion: 'Assertion failed',
  query: 'Element not found',
  thrown: 'Error thrown',
  uncaught: 'Error thrown in your code',
  rejection: 'Unhandled promise rejection',
  timeout: 'Timed out',
};

const Headline = styled.div(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: 6,
  marginTop: 8,
  fontSize: theme.typography.size.s2,
}));

const Origin = styled.strong({ color: '#FF4400' });

const LinkButton = styled.button(({ theme }) => ({
  border: 'none',
  background: 'transparent',
  padding: 0,
  color: theme.color.secondary,
  fontSize: 'inherit',
  fontFamily: theme.typography.fonts.mono,
  cursor: 'pointer',
  textAlign: 'left',
  '&:hover': { textDecoration: 'underline' },
}));

const Code = styled.div(({ theme }) => ({
  margin: '4px 0',
  borderRadius: 4,
  border: `1px solid ${theme.appBorderColor}`,
  fontFamily: theme.typography.fonts.mono,
  fontSize: theme.typography.size.s1,
  overflow: 'auto',
}));

const CodeHeader = styled.div(({ theme }) => ({
  padding: '4px 8px',
  borderBottom: `1px solid ${theme.appBorderColor}`,
  color: theme.textMutedColor,
}));

const CodeLine = styled.div<{ current: boolean }>(({ theme, current }) => ({
  display: 'flex',
  whiteSpace: 'pre',
  background: current ? 'rgba(255, 68, 0, 0.12)' : 'transparent',
  color: current ? theme.color.defaultText : theme.textMutedColor,
}));

const LineNumber = styled.span(({ theme }) => ({
  minWidth: 44,
  paddingRight: 8,
  textAlign: 'right',
  color: theme.textMutedColor,
  userSelect: 'none',
}));

const position = (frame: { file: string; line: number; column: number }) =>
  `${frame.file}:${frame.line}:${frame.column}`;

const CodeFrameView = ({ codeFrame }: { codeFrame: CodeFrame }) => (
  <Code>
    <CodeHeader>{position(codeFrame)}</CodeHeader>
    {codeFrame.lines.map(line => (
      <React.Fragment key={line.number}>
        <CodeLine current={line.number === codeFrame.line}>
          <LineNumber>{line.number === codeFrame.line ? `> ${line.number}` : line.number}</LineNumber>
          {line.text}
        </CodeLine>
        {line.number === codeFrame.line && (
          <CodeLine current={false}>
            <LineNumber />
            <span style={{ color: '#FF4400' }}>{`${' '.repeat(Math.max(0, codeFrame.column - 1))}^`}</span>
          </CodeLine>
        )}
      </React.Fragment>
    ))}
  </Code>
);

const FrameList = ({ frames }: { frames: StackFrame[] }) => {
  const [showLibrary, setShowLibrary] = useState(false);
  const library = frames.filter(frame => frame.library).length;
  const shown = showLibrary ? frames : frames.filter(frame => !frame.library);
  return (
    <Pre as="div" style={{ background: 'transparent', padding: '4px 8px' }}>
      {shown.map((frame, index) => (
        <div key={index} style={{ opacity: frame.library ? 0.6 : 1 }}>
          at {frame.fn ? `${frame.fn} ` : ''}({position(frame)})
        </div>
      ))}
      {library > 0 && (
        <LinkButton onClick={() => setShowLibrary(!showLibrary)}>
          {showLibrary ? 'Hide' : 'Show'} {library} frames from libraries
        </LinkButton>
      )}
    </Pre>
  );
};

/** The step an error happened in, as a link to the DOM snapshot from just before it */
const StepLink = ({ error, testKey }: { error: ErrorInfo; testKey?: string }) => {
  const { step, origin } = error;
  if (!step) {
    return <span>before the first step</span>;
  }
  const when = origin === 'uncaught' || origin === 'rejection' ? 'during' : step.failed ? 'at' : 'after';
  return (
    <span>
      {when} step {step.number}:{' '}
      {testKey ? (
        <LinkButton title="Show the DOM from just before this step" onClick={() => showSnapshot(testKey, step.number)}>
          {step.label}
        </LinkButton>
      ) : (
        <code>{step.label}</code>
      )}
    </span>
  );
};

const ErrorCard = styled.section(({ theme }) => ({
  margin: '8px 0',
  padding: 12,
  border: `1px solid ${theme.appBorderColor}`,
  borderLeft: '3px solid #FF4400',
  borderRadius: 4,
  display: 'grid',
  gap: 8,
  minWidth: 0,
}));

const Comparison = styled.div({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))',
  gap: 8,
});

const ErrorDetail = ({ info, testKey, testName }: { info: ErrorInfo; testKey?: string; testName?: string }) => {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const report = errorReport(info, testName);
  const headline = info.message.split('\n').find(line => line.trim()) ?? 'Unknown error';
  const hasMore = info.message.trim() !== headline.trim();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  };
  return (
    <ErrorCard aria-label="Error details">
      <Headline style={{ marginTop: 0 }}>
        <Origin>{info.origin ? ORIGINS[info.origin] : 'Error'}</Origin>
        {testKey && <StepLink error={info} testKey={testKey} />}
        <Button style={{ marginLeft: 'auto' }} onClick={copy}>
          {copyState === 'copied' ? 'Copied' : 'Copy error report'}
        </Button>
      </Headline>
      <div style={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{headline}</div>
      {info.comparison ? (
        <Comparison>
          <div style={{ minWidth: 0 }}>
            <strong>Expected</strong>
            <Pre style={{ background: 'rgba(102, 191, 60, 0.12)', color: 'inherit' }}>{info.comparison.expected}</Pre>
          </div>
          <div style={{ minWidth: 0 }}>
            <strong>Received</strong>
            <Pre style={{ background: 'rgba(255, 68, 0, 0.12)', color: 'inherit' }}>{info.comparison.actual}</Pre>
          </div>
        </Comparison>
      ) : info.diff ? (
        <Pre>{info.diff}</Pre>
      ) : null}
      {info.codeFrame && <CodeFrameView codeFrame={info.codeFrame} />}
      {hasMore && (
        <details>
          <summary style={{ cursor: 'pointer' }}>Full error message</summary>
          <Pre>{info.message}</Pre>
        </details>
      )}
      {(info.frames?.length || info.stack) && (
        <details>
          <summary style={{ cursor: 'pointer' }}>Stack trace</summary>
          {info.frames?.length ? <FrameList frames={info.frames} /> : <Pre>{info.stack}</Pre>}
        </details>
      )}
      {copyState === 'manual' && (
        <label>
          Copy this report manually:
          <textarea
            aria-label="Error report"
            readOnly
            value={report}
            onFocus={event => event.currentTarget.select()}
            rows={8}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box' }}
          />
        </label>
      )}
      <span role="status" style={{ fontSize: 12 }}>
        {copyState === 'copied' ? 'Error report copied to clipboard.' : ''}
      </span>
    </ErrorCard>
  );
};

export const ErrorView = ({
  error,
  testKey,
  testName,
}: {
  error: ErrorInfo[];
  testKey?: string;
  testName?: string;
}) => (
  <>
    {error.map((info, index) => (
      <ErrorDetail key={`${index}:${info.message}`} info={info} testKey={testKey} testName={testName} />
    ))}
  </>
);

export const ConsoleErrors = ({ messages }: { messages: string[] }) =>
  messages.length === 0 ? null : (
    <details>
      <summary style={{ cursor: 'pointer', fontSize: 12 }}>Logged with console.error ({messages.length})</summary>
      {messages.map((message, index) => (
        <Pre key={index} style={{ background: 'transparent' }}>
          {message}
        </Pre>
      ))}
    </details>
  );
