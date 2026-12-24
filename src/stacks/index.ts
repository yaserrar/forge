/** Registry of every stack, by id. */
import { express } from './express';
import { fastapi } from './fastapi';
import { goStack } from './go';
import { nest } from './nest';
import { nextFrontend } from './next-frontend';
import { nextFullstack } from './next-fullstack';
import type { Stack, StackId } from './types';
import { vite } from './vite';

export const stacks: Record<StackId, Stack> = {
  fastapi,
  go: goStack,
  nest,
  express,
  'next-fullstack': nextFullstack,
  'next-frontend': nextFrontend,
  vite,
};

export const STACK_IDS = Object.keys(stacks) as StackId[];

export function getStack(id: StackId): Stack {
  const stack = stacks[id];
  if (!stack) throw new Error(`forge: unknown stack "${id}"`);
  return stack;
}
