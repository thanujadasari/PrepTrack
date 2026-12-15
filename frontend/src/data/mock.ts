// SAMPLE DATA ONLY - replaced by real API data in Phase 9.
export type Q = { id: number; title: string; platform: string; difficulty: 'Easy'|'Medium'|'Hard'; topic: string; status: 'Not Started'|'In Progress'|'Solved'; notes: string }
export const questions: Q[] = [
  { id: 1, title: 'Two Sum', platform: 'LeetCode', difficulty: 'Easy', topic: 'Arrays', status: 'Solved', notes: 'Use a hash map.' },
  { id: 2, title: 'Longest Substring Without Repeating Characters', platform: 'LeetCode', difficulty: 'Medium', topic: 'Sliding Window', status: 'Solved', notes: '' },
  { id: 3, title: 'Merge k Sorted Lists', platform: 'LeetCode', difficulty: 'Hard', topic: 'Linked Lists', status: 'In Progress', notes: 'Try a min-heap.' },
  { id: 4, title: 'Coin Change', platform: 'GeeksforGeeks', difficulty: 'Medium', topic: 'Dynamic Programming', status: 'Not Started', notes: '' },
  { id: 5, title: 'Number of Islands', platform: 'HackerRank', difficulty: 'Medium', topic: 'Graphs', status: 'Solved', notes: '' },
]
export const weekly = [
  { day: 'Mon', solved: 3 }, { day: 'Tue', solved: 5 }, { day: 'Wed', solved: 2 },
  { day: 'Thu', solved: 6 }, { day: 'Fri', solved: 4 }, { day: 'Sat', solved: 7 }, { day: 'Sun', solved: 1 },
]
export const difficulty = [{ name: 'Easy', value: 42 }, { name: 'Medium', value: 31 }, { name: 'Hard', value: 9 }]
export const platforms = [
  { name: 'LeetCode', username: 'sample_user', connected: true, total: 58, easy: 30, medium: 22, hard: 6, synced: '2 hours ago' },
  { name: 'HackerRank', username: '', connected: false, total: 0, easy: 0, medium: 0, hard: 0, synced: 'Never' },
  { name: 'GeeksforGeeks', username: '', connected: false, total: 0, easy: 0, medium: 0, hard: 0, synced: 'Never' },
  { name: 'CodeChef', username: '', connected: false, total: 0, easy: 0, medium: 0, hard: 0, synced: 'Never' },
]
export const topics = [
  { topic: 'Arrays', solved: 18, accuracy: 85 }, { topic: 'Graphs', solved: 6, accuracy: 52 },
  { topic: 'Dynamic Programming', solved: 4, accuracy: 38 }, { topic: 'Trees', solved: 11, accuracy: 70 },
]
export const revisions = [
  { id: 1, title: 'Two Sum', date: 'Today', state: 'Due' }, { id: 2, title: 'Coin Change', date: '2 days ago', state: 'Overdue' },
  { id: 3, title: 'Number of Islands', date: 'In 3 days', state: 'Upcoming' }, { id: 4, title: 'Merge Intervals', date: 'Last week', state: 'Completed' },
]
