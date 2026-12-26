import { LoadingOutlined } from '@ant-design/icons';
import { Button, type ButtonProps } from 'antd';

interface Props extends Omit<ButtonProps, 'loading'> {
  /** The request this button started is still running. */
  busy?: boolean;
}

/**
 * A button that starts a request. Ant Design can leave its faded loading icon in the
 * page, which would keep "loading" in the button's name, so the icon is aria-hidden.
 */
export const ActionButton = ({ busy = false, ...button }: Props) => (
  <Button {...button} aria-busy={busy} loading={busy && { icon: <LoadingOutlined aria-hidden="true" /> }} />
);
