import { useCallback, useEffect, useRef, useState } from "react";

type QA = { question: string; answer?: string; transcript?: string };

export default function useVapiInterview() {
    const [questions, setQuestions] = useState<QA[]>([]);
    const [currentIndex, setCurrentIndex] = useState<number>(-1);
    const [transcripts, setTranscripts] = useState<QA[]>([]);
    const [running, setRunning] = useState(false);
    const recognitionRef = useRef<any>(null);
    const onResultRef = useRef<(qIndex: number, transcript: string) => void | null>(null);

    // ---- helper: SpeechSynthesis (TTS) ----
    const speak = useCallback(async (text: string) => {
        if (!("speechSynthesis" in window)) {
            console.warn("No speechSynthesis available in this browser.");
            return;
        }
        await new Promise<void>((resolve) => {
            const utter = new SpeechSynthesisUtterance(text);
            utter.rate = 1; // adjust rate if you want
            utter.onend = () => resolve();
            utter.onerror = () => resolve();
            window.speechSynthesis.cancel(); // stop any ongoing
            window.speechSynthesis.speak(utter);
        });
    }, []);

    // ---- helper: SpeechRecognition (STT) ----
    const createRecognition = useCallback(() => {
        const SpeechRecognition: any =
            (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn("SpeechRecognition not supported in this browser.");
            return null;
        }
        const rec = new SpeechRecognition();
        rec.lang = "en-US";
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        return rec;
    }, []);

    // load questions (can be set externally via setQuestionsFromServer)
    const setQuestionsFromServer = useCallback((qs: string[]) => {
        const arr = qs.map(q => ({ question: q }));
        setQuestions(arr);
        setTranscripts(arr.map(q => ({ question: q.question })));
    }, []);

    // call this to begin the interview
    const startInterview = useCallback(() => {
        if (!questions || questions.length === 0) {
            console.warn("No questions to ask. Call setQuestionsFromServer() first.");
            return;
        }

        // reset
        setCurrentIndex(0);
        setRunning(true);

        // kick off asking loop
        (async function askLoop(idx: number) {
            if (idx >= questions.length || !running && idx !== 0) {
                // finished
                setRunning(false);
                setCurrentIndex(-1);
                return;
            }
            // speak the question
            await speak(questions[idx].question);

            // start listening for answer
            const rec = createRecognition();
            if (!rec) {
                // fallback: no recognition available, proceed after a pause
                await new Promise(r => setTimeout(r, 3500));
                // continue to next
                setCurrentIndex(prev => prev + 1);
                if (idx + 1 < questions.length) askLoop(idx + 1);
                else {
                    setRunning(false);
                    setCurrentIndex(-1);
                }
                return;
            }

            recognitionRef.current = rec;

            rec.onresult = (event: any) => {
                const text = event.results[0][0].transcript;
                // save transcript
                setTranscripts(prev => {
                    const copy = [...prev];
                    copy[idx] = { ...copy[idx], transcript: text, answer: text };
                    return copy;
                });
                // proceed to next question
                setCurrentIndex(prev => prev + 1);
                rec.stop(); // stop recognition
                if (idx + 1 < questions.length) {
                    askLoop(idx + 1);
                } else {
                    // done
                    setRunning(false);
                    setCurrentIndex(-1);
                }
            };

            rec.onerror = (e: any) => {
                console.error("SpeechRecognition error", e);
                // continue to next question anyway
                setCurrentIndex(prev => prev + 1);
                rec.stop();
                if (idx + 1 < questions.length) askLoop(idx + 1);
                else {
                    setRunning(false);
                    setCurrentIndex(-1);
                }
            };

            rec.onend = () => {
                // if onresult didn't fire, we still want to move on after a short pause
                const existing = transcripts[idx];
                if (!existing || !existing.transcript) {
                    // push empty or note no transcript
                    setTranscripts(prev => {
                        const copy = [...prev];
                        copy[idx] = { ...copy[idx], transcript: copy[idx]?.transcript ?? "" };
                        return copy;
                    });
                    if (idx + 1 < questions.length) askLoop(idx + 1);
                    else {
                        setRunning(false);
                        setCurrentIndex(-1);
                    }
                }
            };

            try {
                rec.start();
            } catch (err) {
                console.warn("Recognition start error", err);
                // fallback: advance
                setTimeout(() => {
                    if (idx + 1 < questions.length) askLoop(idx + 1);
                    else {
                        setRunning(false);
                        setCurrentIndex(-1);
                    }
                }, 1000);
            }
        })(0);
    }, [questions, speak, createRecognition, transcripts, running]);

    const stopInterview = useCallback(() => {
        setRunning(false);
        try {
            if (recognitionRef.current) recognitionRef.current.stop();
        } catch (e) { }
        setCurrentIndex(-1);
        // cancel TTS as well
        try { window.speechSynthesis.cancel(); } catch (e) { }
    }, []);

    // helper to fetch questions from your backend
    const fetchQuestions = useCallback(async (payload: { jobTitle: string; jobDescription?: string; type?: string }) => {
        const res = await fetch("/api/generateQuestions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            throw new Error("Failed to generate questions");
        }
        const data = await res.json();
        // expecting data.questions = string[]
        if (Array.isArray(data.questions)) {
            setQuestionsFromServer(data.questions);
            return data.questions;
        } else {
            throw new Error("Unexpected response from generateQuestions API");
        }
    }, [setQuestionsFromServer]);

    useEffect(() => {
        // cleanup on unmount
        return () => {
            try { window.speechSynthesis.cancel(); } catch (e) { }
            try { recognitionRef.current && recognitionRef.current.stop(); } catch (e) { }
        };
    }, []);

    return {
        questions: transcripts,
        currentIndex,
        running,
        setQuestionsFromServer,
        startInterview,
        stopInterview,
        fetchQuestions
    };
}
