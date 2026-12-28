const story = () => ({ _tag: 'Story' });

export const Default = story();

export let callCount = 0;
export function hit() {
  callCount++;
}
