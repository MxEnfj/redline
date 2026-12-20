// Mood check questions (spec 2, section 7.2). Sliders run -2 (left) to +2 (right), starting at 0.

export const PART_1 = [
  { id: 'q1', short: 'Want to sleep', text: 'How much do you want to sleep right now?', left: 'A lot', right: 'Not at all' },
  { id: 'q2', short: 'Recovered', text: 'How recovered and ready to work out do you feel right now?', left: 'Not at all (sore)', right: 'Sounds easy' },
  {
    id: 'q3', short: 'Open loops',
    text: 'How many thoughts are currently on your mind without clear resolution? Issues, unaddressed decisions, urgent things to remember, hard things being avoided?',
    left: 'A lot', right: 'Nothing at all',
  },
  { id: 'q4', short: 'Looking forward', text: 'How much are you looking forward to the next few weeks?', left: 'Dreadful', right: 'Excited, impatient' },
  { id: 'q5', short: 'Distraction pressure', text: 'How much distraction pressure do you feel right now?', left: 'Physically uncomfortable', right: 'Nothing at all' },
  { id: 'q6', short: 'Bad news lately', text: 'Did a lot of annoyances, negative news, or unexpected bad experiences happen lately?', left: 'Too many', right: 'Not at all' },
  { id: 'q7', short: 'Driven', text: 'How driven do you feel right now?', left: 'None, just want peace', right: "Let's start right now" },
]

export const PART_2 = [
  { id: 'q9', short: 'Hungry', text: 'How hungry do you feel?', left: 'Too noticeable', right: 'Not at all' },
  { id: 'q10', short: 'Carefree', text: 'How free do you currently feel to do whatever you want without worrying about anything?', left: 'Not at all', right: 'Fully carefree' },
  { id: 'q11', short: 'Clear on today', text: 'As for your goals, how clear do you feel on what exactly to do today without much thinking?', left: 'No clue', right: 'Super obvious' },
]

export const FEELINGS = [
  ['happy', 'Happy'], ['calm', 'Calm'], ['tired', 'Tired'], ['sad', 'Sad'], ['mad', 'Mad'],
]

export const signed = (v) => (v > 0 ? `+${v}` : `${v}`)
export const hasPart2 = (answers) => PART_2.some((q) => answers?.[q.id] !== undefined && answers?.[q.id] !== null)
