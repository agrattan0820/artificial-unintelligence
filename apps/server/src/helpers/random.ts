export function getRandomInt(min: number, max: number) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min) + min); // The maximum is exclusive and the minimum is inclusive
}

export function shuffleArray<T>(arr: T[]) {
  for (let i = 0; i < arr.length - 2; i++) {
    const randNum = getRandomInt(i, arr.length);
    const current = arr[i];
    const swap = arr[randNum];
    if (current === undefined || swap === undefined) {
      throw new Error("Shuffle index out of bounds");
    }
    arr[i] = swap;
    arr[randNum] = current;
  }

  return arr;
}
