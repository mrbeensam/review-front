/** One background queue, so that only one film is being worked on at a time. */
let last: Promise<unknown> = Promise.resolve()

export function enqueue(job: () => Promise<unknown>) {
  last = last.then(job).catch((error) => console.error(error))
}
