// Deeper project notes used by the portfolio chatbot (server-side only).
// Empty strings are automatically skipped so they never waste prompt tokens.
// Only verified facts are included here; planned features are explicitly marked.

export const botNotes = {
  netauditai: {
    problem: "Assess multi-vendor network configs against security controls (SIH26155) without blindly trusting an AI model.",
    myContribution: "",
    keyDecisions: "Separates deterministic parsing, vendor detection, evidence collection, and control evaluation from optional AI assistance. Distinguishes confirmed evidence from uncertain info; AI suggestions require human confirmation. Considers CIS, NIST 800-53, DISA STIG, ISO 27001, and redacting sensitive config data.",
    hardestBug: "",
    result: "",
    limitations: "Do not confuse older repo 26155 with newer sih-26155. Not all framework or device-collection details are verified."
  },
  "code-tracer": {
    problem: "Visualize real program execution (flow, variables, call stack, memory, pointers) instead of relying only on print statements.",
    myContribution: "",
    keyDecisions: "Uses GDB/MI (C), JDI/JDWP (Java), and sys.settrace (Python) behind a FastAPI backend rather than an LLM explaining code.",
    hardestBug: "",
    result: "",
    limitations: "Tracing capabilities vary by language; not equivalent to a production debugger."
  },
  "emotion-tracker": {
    problem: "",
    myContribution: "",
    keyDecisions: "",
    hardestBug: "",
    result: "",
    limitations: "Computer vision experiment; make no accuracy or diagnostic claims."
  },
  "chess-assist": {
    problem: "Explain chess mistakes in plain English for learners instead of only showing evaluation scores.",
    myContribution: "",
    keyDecisions: "",
    hardestBug: "",
    result: "",
    limitations: "Do not invent search optimizations, evaluation algorithms, or engine strength."
  },
  tempo: {
    problem: "Build a native offline desktop focus app instead of another browser tab.",
    myContribution: "",
    keyDecisions: "Built in Rust (egui/eframe, rusqlite/SQLite, CPAL audio, global hotkeys) with modular architecture. Must stay fully offline without an account. A Java 21 / Spring Boot 3 backend (tempo-server) for sync/leaderboards/presence is only a planned future idea, not built yet.",
    hardestBug: "",
    result: "",
    limitations: "Rust is an actively developing skill, not advanced mastery. Planned backend features are not implemented."
  },
  saarthi: {
    problem: "Make college student mental health resources more accessible, exploring privacy-conscious AI integration.",
    myContribution: "",
    keyDecisions: "",
    hardestBug: "",
    result: "",
    limitations: "Not medical care or a replacement for professionals. Not every proposed feature is verified as fully implemented."
  },
  "time-complexity": {
    problem: "Analyze time complexity using static analysis rather than asking an LLM to guess Big-O.",
    myContribution: "",
    keyDecisions: "Uses Node.js and Tree-sitter (C, C++, Java, Python) with an intermediate representation pipeline.",
    hardestBug: "",
    result: "",
    limitations: "Analytical approximation, not an exact oracle for arbitrary programs."
  },
  "hms-oops-proj": {
    problem: "",
    myContribution: "",
    keyDecisions: "Separate Java packages for Person, Room, Booking, Payment.",
    hardestBug: "",
    result: "",
    limitations: "Academic OOP console project, not a production platform."
  },
  "encryption-chat": {
    problem: "",
    myContribution: "",
    keyDecisions: "",
    hardestBug: "",
    result: "",
    limitations: "Security protocol and encryption design are unverified; never claim it is cryptographically secure."
  },
  "ascii-art": {
    problem: "",
    myContribution: "",
    keyDecisions: "Background capture thread + JavaFX render thread coordinated with double-buffering and locks (OpenCV 4.9, JavaFX 21, Maven, JDK 17+).",
    hardestBug: "",
    result: "",
    limitations: ""
  },
  "linkedin-larper": {
    problem: "",
    myContribution: "",
    keyDecisions: "Next.js 15, TypeScript, Groq (Llama 3.3 70B), Zod structured output validation, rate limiting; in-memory by default.",
    hardestBug: "",
    result: "",
    limitations: "Humorous score only, not an objectively validated measure."
  }
};
