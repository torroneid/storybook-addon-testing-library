import { fn } from 'storybook/test';

import preview from '../../.storybook/preview';
import { TodoList } from './TodoList';

const meta = preview.meta({
  component: TodoList,
  args: {
    onChange: fn(),
  },
});

export const Empty = meta.story();

export const WithTodos = meta.story({
  args: {
    initialTodos: [
      { id: 1, title: 'Write specs', done: false },
      { id: 2, title: 'Review PR', done: true },
      { id: 3, title: 'Ship it', done: false },
    ],
  },
});

export const AllDone = meta.story({
  args: {
    initialTodos: [
      { id: 1, title: 'Write specs', done: true },
      { id: 2, title: 'Review PR', done: true },
    ],
  },
});
