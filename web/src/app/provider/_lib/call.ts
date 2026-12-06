// Video visits on today's schedule (demo): a newly enrolled member whose PT plan is drafted from
// the conversation instead of the enrollment form. The queue's "Join call" opens /provider/call/{id}.

export const VIDEO_VISITS: Record<string, { time: string; reason: string }> = {
  Jocelyn: { time: "10:30 AM", reason: "Right knee pain: talk through a home PT trial to avoid surgery" },
};

export const videoVisitOf = (name: string) => VIDEO_VISITS[name.trim()];
export const callHref = (memberId: string) => `/provider/call/${encodeURIComponent(memberId)}`;

// A rehearsed conversation, for when the microphone or live captions aren't available.
export const SAMPLE_CONVERSATION: { who: "Dr. Shah" | "Jocelyn"; text: string }[] = [
  { who: "Dr. Shah", text: "Hi Jocelyn, thanks for hopping on. How's the right knee been since we last talked?" },
  { who: "Jocelyn", text: "Honestly about the same. Most days it's a five out of ten, worse in the evening." },
  { who: "Dr. Shah", text: "What's the hardest thing day to day?" },
  { who: "Jocelyn", text: "Stairs. My apartment is on the third floor and going down is the worst. Getting up after sitting a long time too." },
  { who: "Dr. Shah", text: "The orthopedic surgeon mentioned surgery down the line. Before that, I'd like you to do a six-week home exercise program. Short sessions with a video coach on your phone." },
  { who: "Jocelyn", text: "I'd really like to avoid surgery. My goal is to go hiking with my grandson in the spring." },
  { who: "Dr. Shah", text: "That's a great goal. How many days a week can you realistically do ten or fifteen minutes?" },
  { who: "Jocelyn", text: "Weekday mornings are fine. Weekends my grandkids visit, so maybe five days." },
  { who: "Dr. Shah", text: "Five days works. Anything you can't do, like getting down on the floor?" },
  { who: "Jocelyn", text: "Kneeling is rough, but I can hold onto the kitchen counter and I have a sturdy chair." },
  { who: "Dr. Shah", text: "Perfect. I'll set it up and you'll get a text with the link. If the pain goes up, the program will check in with you." },
];

export const sampleTranscript = () => SAMPLE_CONVERSATION.map((l) => `${l.who}: ${l.text}`).join("\n");
