import { Alert, Button } from 'antd';
import type { ReactNode } from 'react';

interface Props {
  type?: 'error' | 'warning' | 'info';
  children: ReactNode;
  detail?: ReactNode;
  onRetry?: () => void;
}

export const Notice = ({ type = 'error', children, detail, onRetry }: Props) => (
  <Alert
    role="alert"
    className="mb-4"
    type={type}
    showIcon
    title={children}
    description={detail}
    action={
      onRetry && (
        <Button size="small" onClick={onRetry}>
          Try again
        </Button>
      )
    }
  />
);
