import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '页面内容解析或渲染时遇到异常。',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ShuQian ErrorBoundary]', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'var(--paper, #F6EFE4)',
          color: 'var(--ink, #2D2520)',
        }}
      >
        <div
          className="wl-card"
          style={{
            maxWidth: 460,
            width: '100%',
            padding: '24px 26px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            borderRadius: 18,
            background: 'var(--sheet, #FFFDF9)',
            border: '1.5px solid var(--card-edge, #E3D8C8)',
            boxShadow: 'var(--shadow-md, 0 10px 28px rgba(45,37,32,0.08))',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.14rem' }}>页面渲染遇到意外中断</h2>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-2, #6B5D52)', lineHeight: 1.6 }}>
            学习进度与笔记本数据均已自动保存在本地，点击下方按钮即可恢复页面。
          </p>
          {this.state.message && (
            <code
              style={{
                fontSize: '0.78rem',
                padding: '8px 10px',
                borderRadius: 8,
                background: 'var(--paper-deep, #EFE6D8)',
                color: 'var(--ink-2, #6B5D52)',
                wordBreak: 'break-word',
              }}
            >
              {this.state.message}
            </code>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <button
              type="button"
              className="wl-btn wl-btn-primary"
              onClick={() => window.location.reload()}
            >
              重新加载界面
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-soft"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              尝试继续
            </button>
          </div>
        </div>
      </div>
    );
  }
}
