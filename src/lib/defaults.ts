import type { MemoryCategory, MemoryItem, ProjectItem, RamMode, TaskItem } from '../types.ts';

export interface ModeMeta {
  id: RamMode;
  label: string;
  shortLabel: string;
  description: string;
  samplePrompts: string[];
}

export const RAM_MODES: ModeMeta[] = [
  {
    id: 'idea',
    label: 'Idea Lab',
    shortLabel: 'Idea Lab',
    description: '10-step analysis separating facts, assumptions, hypotheses, and practical plans.',
    samplePrompts: [
      'Analyze an idea: a device or app that translates farmer crop quality photos directly into fair local market pricing.',
      'What if time is an emergent property of quantum entanglement rather than a fundamental dimension?',
      'Challenge my assumption that general-purpose AI assistants are better than focused domain agents.',
    ],
  },
  {
    id: 'science',
    label: 'Science Research',
    shortLabel: 'Science',
    description: 'First-principles explanations from intuition to equations, separating established science from speculation.',
    samplePrompts: [
      'Explain Hawking radiation from simple intuition up to the temperature equation.',
      'How do qubits stay in superposition, and where does quantum decoherence break them?',
      'Search recent verified findings about dark energy and whether the cosmological constant might evolve.',
    ],
  },
  {
    id: 'startup',
    label: 'Startup Advisor',
    shortLabel: 'Startup',
    description: 'Architecture, competitors, MVP scope, revenue models, and realistic execution roadmaps.',
    samplePrompts: [
      'Design a lean MVP architecture for an AI model recommendation platform based on user tasks and cost.',
      'Help me compare competitors and revenue models for a farmer-to-market price discovery app in India.',
      'What privacy and security decisions should I make before launching a personal AI agent publicly?',
    ],
  },
  {
    id: 'engineering',
    label: 'AI Engineering Mentor',
    shortLabel: 'Engineering',
    description: 'Step-by-step Python, Java, ML, APIs, and quantum computing guidance with a practice task.',
    samplePrompts: [
      'Teach me how embeddings and cosine similarity work in Python — explain why before showing code.',
      'Walk me through designing a REST API with authentication and a database schema for a beginner portfolio project.',
      'Compare how Python and Java handle memory and concurrency, and give me a small test exercise.',
    ],
  },
  {
    id: 'philosophy',
    label: 'Philosophy',
    shortLabel: 'Philosophy',
    description: 'Multiple perspectives, thought experiments, and logical inquiry without imposing beliefs.',
    samplePrompts: [
      'Does consciousness emerge purely from computation, or does the hard problem point to something missing?',
      'Explore freedom vs. determinism using logical arguments and modern neuroscience.',
      'How can human equality be grounded logically when individuals differ in abilities and circumstances?',
    ],
  },
  {
    id: 'assistant',
    label: 'Assistant',
    shortLabel: 'Assistant',
    description: 'Direct answers, math calculations, research, task proposals, and message drafts.',
    samplePrompts: [
      'Calculate the Schwarzschild radius of a 10-solar-mass black hole and explain what that distance means.',
      'Create a focused 3-task study plan for learning FastAPI basics this week.',
      'Draft a polite WhatsApp message asking a local agricultural officer about mandi price data.',
    ],
  },
];

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  learning: 'Learning Progress',
  goals: 'Long-Term Goals',
  projects: 'Startup Projects',
  preferences: 'Preferences',
  decisions: 'Decisions',
  interests: 'Interests',
};

const now = new Date().toISOString();

export const INITIAL_MEMORIES: MemoryItem[] = [
  {
    id: 'mem-1',
    category: 'interests',
    title: 'Core Scientific Interests',
    content:
      'Origin of the universe, quantum mechanics, quantum computing, cosmology, black holes, dimensions, time, and the nature of reality.',
    enabled: true,
    updatedAt: now,
  },
  {
    id: 'mem-2',
    category: 'interests',
    title: 'Philosophical Exploration',
    content:
      'Consciousness, human equality, freedom, meaning, existentialism, and how science and philosophy relate without dogmatic conclusions.',
    enabled: true,
    updatedAt: now,
  },
  {
    id: 'mem-3',
    category: 'learning',
    title: 'Engineering & CS Track',
    content:
      'Actively learning Python, Java, AI/ML engineering, APIs, databases, deployment, and foundational quantum computing. Prefers understanding how and why before copying code.',
    enabled: true,
    updatedAt: now,
  },
  {
    id: 'mem-4',
    category: 'projects',
    title: 'Startup Ideas of Interest',
    content:
      'AI model recommendation platform, intelligent personal AI assistants/agents, and a farmer-to-market price comparison and buyer connection app.',
    enabled: true,
    updatedAt: now,
  },
  {
    id: 'mem-5',
    category: 'preferences',
    title: 'Reasoning & Communication Style',
    content:
      'Values evidence over authority, calm logical critique, simple English by default (Telugu-English mixed when helpful), and honest uncertainty.',
    enabled: true,
    updatedAt: now,
  },
  {
    id: 'mem-6',
    category: 'goals',
    title: 'Long-Term Mission',
    content:
      'Become a strong independent AI engineer, sharpen analytical thinking, explore science and philosophy deeply, and ship real working startups.',
    enabled: true,
    updatedAt: now,
  },
];

export const INITIAL_TASKS: TaskItem[] = [
  {
    id: 'task-1',
    title: 'Sketch MVP data flow for Farmer-to-Market app',
    notes: 'List required inputs: crop type, district, daily mandi price, buyer offer, transport cost.',
    category: 'Startup',
    priority: 'High',
    dueDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    completed: false,
    createdAt: now,
  },
  {
    id: 'task-2',
    title: 'Implement cosine similarity from scratch in Python',
    notes: 'Write the dot product and vector norm manually before comparing with NumPy.',
    category: 'Learning',
    priority: 'Medium',
    dueDate: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
    completed: false,
    createdAt: now,
  },
  {
    id: 'task-3',
    title: 'Compare established facts vs. hypotheses on quantum time',
    notes: 'Review Page-Wootters mechanism and distinguish mathematical formalism from experimental proof.',
    category: 'Research',
    priority: 'Low',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    completed: false,
    createdAt: now,
  },
];

export const INITIAL_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-farmer-market',
    kind: 'startup',
    name: 'Farmer-to-Market Price Platform',
    summary:
      'Helps farmers compare nearby market prices, net transport costs, and connect transparently with verified buyers.',
    status: 'Exploring',
    focusAreas: ['Market Discovery', 'AgriTech', 'Price Transparency', 'Voice/Regional UX'],
    nextStep: 'Validate which local market price data sources are reliably updated daily.',
    notes: 'Consider Telugu-English voice input so rural users can compare prices effortlessly.',
    updatedAt: now,
  },
  {
    id: 'proj-ai-recommender',
    kind: 'startup',
    name: 'AI Model Recommendation Platform',
    summary:
      'Recommends the right AI model for a developer or business task based on reasoning depth, latency, privacy, and cost.',
    status: 'Exploring',
    focusAreas: ['AI Evaluation', 'Cost Optimization', 'Developer Tools'],
    nextStep: 'Define 5 core user task dimensions and build a small structured benchmark table.',
    notes: 'Avoid vanity leaderboard scores; tie recommendations to reproducible task criteria.',
    updatedAt: now,
  },
  {
    id: 'proj-ram-agent',
    kind: 'startup',
    name: 'RAM Personal AI Agent',
    summary:
      'A personal thinking partner that remembers goals, challenges weak assumptions, teaches engineering, and supports research.',
    status: 'Building',
    focusAreas: ['Agents', 'Persistent Memory', 'Scientific Reasoning'],
    nextStep: 'Test Idea Lab and Engineering Mentor modes on a real weekly study workflow.',
    notes: 'Keep memory transparent so every stored item can be inspected, edited, or deleted.',
    updatedAt: now,
  },
  {
    id: 'proj-ml-track',
    kind: 'learning',
    name: 'Python, Java & AI Engineering Foundations',
    summary:
      'Structured hands-on progression through data structures, REST APIs, ML fundamentals, databases, and cloud deployment.',
    status: 'Building',
    focusAreas: ['Python', 'Java', 'APIs & Databases', 'Machine Learning'],
    nextStep: 'Build a small CLI + REST API project demonstrating clean error handling and tests.',
    notes: 'Always explain the underlying mechanism before reading or accepting generated code.',
    updatedAt: now,
  },
  {
    id: 'proj-quantum-track',
    kind: 'learning',
    name: 'Quantum Computing & Cosmology Study',
    summary:
      'Bridging conceptual intuition with linear algebra, qubits, quantum gates, relativity, and open questions in physics.',
    status: 'Exploring',
    focusAreas: ['Linear Algebra', 'Qubits', 'General Relativity', 'Cosmology'],
    nextStep: 'Review complex vector spaces and Dirac bra-ket notation step by step.',
    notes: 'Keep strict notes separating experimentally verified facts from open hypotheses.',
    updatedAt: now,
  },
];
