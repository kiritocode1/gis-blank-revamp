"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Mic, MicOff, Loader2 } from "lucide-react";

interface WorkerMessage {
	type: "transcribe";
	audio: Float32Array;
	sampleRate: number;
}

interface WorkerResponse {
	status: "initiate" | "ready" | "complete" | "error";
	text?: string;
	error?: string;
	progress?: number;
}

export default function SpeechToTextPage() {
	const [transcript, setTranscript] = useState<string>("");
	const [isRecording, setIsRecording] = useState<boolean>(false);
	const [isProcessing, setIsProcessing] = useState<boolean>(false);
	const [isReady, setIsReady] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	const [progress, setProgress] = useState<number>(0);

	const workerRef = useRef<Worker | null>(null);
	const mediaRecorderRef = useRef<MediaRecorder | null>(null);
	const audioChunksRef = useRef<Blob[]>([]);
	const streamRef = useRef<MediaStream | null>(null);

	useEffect(() => {
		if (!workerRef.current) {
			workerRef.current = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
		}

		const worker = workerRef.current;

		const handleMessage = (e: MessageEvent<WorkerResponse>) => {
			switch (e.data.status) {
				case "initiate":
					setIsProcessing(true);
					if (e.data.progress !== undefined) {
						setProgress(e.data.progress);
					}
					break;
				case "ready":
					setIsReady(true);
					break;
				case "complete":
					if (e.data.text) {
						setTranscript((prev) => (prev ? `${prev} ${e.data.text}` : e.data.text || ""));
					}
					setIsProcessing(false);
					break;
				case "error":
					setError(e.data.error || "Unknown error");
					setIsProcessing(false);
					break;
			}
		};

		worker.addEventListener("message", handleMessage);

		return () => {
			worker.removeEventListener("message", handleMessage);
		};
	}, []);

	const processAudio = useCallback(async (audioBlob: Blob) => {
		try {
			const audioContext = new AudioContext({ sampleRate: 16000 });
			const arrayBuffer = await audioBlob.arrayBuffer();
			const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

			const float32Array = audioBuffer.getChannelData(0);

			if (workerRef.current) {
				workerRef.current.postMessage({
					type: "transcribe",
					audio: float32Array,
					sampleRate: audioContext.sampleRate,
				} as WorkerMessage);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to process audio");
			setIsProcessing(false);
		}
	}, []);

	const startRecording = useCallback(async () => {
		try {
			setError(null);
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			streamRef.current = stream;

			const mediaRecorder = new MediaRecorder(stream, {
				mimeType: "audio/webm",
			});
			mediaRecorderRef.current = mediaRecorder;
			audioChunksRef.current = [];

			mediaRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) {
					audioChunksRef.current.push(event.data);
				}
			};

			mediaRecorder.onstop = async () => {
				if (audioChunksRef.current.length > 0) {
					const audioBlob = new Blob(audioChunksRef.current, {
						type: "audio/webm",
					});
					setIsProcessing(true);
					await processAudio(audioBlob);
				}
			};

			mediaRecorder.start();
			setIsRecording(true);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to access microphone. Please check permissions.");
		}
	}, [processAudio]);

	const stopRecording = useCallback(() => {
		if (mediaRecorderRef.current && isRecording) {
			mediaRecorderRef.current.stop();
			setIsRecording(false);
		}

		if (streamRef.current) {
			streamRef.current.getTracks().forEach((track) => track.stop());
			streamRef.current = null;
		}
	}, [isRecording]);

	const handleToggleRecording = useCallback(() => {
		if (isRecording) {
			stopRecording();
		} else {
			startRecording();
		}
	}, [isRecording, startRecording, stopRecording]);

	return (
		<div className="container mx-auto p-8 max-w-4xl">
			<h1 className="text-4xl font-bold mb-2">Speech to Text</h1>
			<p className="text-muted-foreground mb-8">Using Whisper-base model for transcription</p>

			<div className="space-y-6">
				<div className="flex items-center gap-4">
					<Button
						onClick={handleToggleRecording}
						disabled={isProcessing}
						size="lg"
						variant={isRecording ? "destructive" : "default"}
						className="flex items-center gap-2"
					>
						{isProcessing ? <Loader2 className="h-5 w-5 animate-spin" /> : isRecording ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
						{isProcessing ? "Processing..." : isRecording ? "Stop Recording" : "Start Recording"}
					</Button>

					{isProcessing && progress > 0 && (
						<div className="flex-1">
							<div className="text-sm text-muted-foreground mb-1">Loading model: {Math.round(progress )}%</div>
							<div className="w-full bg-secondary rounded-full h-2">
								<div
									className="bg-primary h-2 rounded-full transition-all"
									style={{ width: `${progress }%` }}
								/>
							</div>
						</div>
					)}
				</div>

				{error && (
					<div className="p-4 bg-destructive/10 border border-destructive/20 rounded-md">
						<p className="text-destructive text-sm">{error}</p>
					</div>
				)}

				<div className="space-y-2">
					<label className="text-sm font-medium">Transcript:</label>
					<div className="min-h-[200px] p-4 border rounded-md bg-muted/50">
						{transcript ? (
							<p className="whitespace-pre-wrap">{transcript}</p>
						) : (
							<p className="text-muted-foreground">{isReady ? "Click &apos;Start Recording&apos; to begin..." : "Loading model..."}</p>
						)}
					</div>
				</div>

				{transcript && (
					<Button
						onClick={() => setTranscript("")}
						variant="outline"
						size="sm"
					>
						Clear Transcript
					</Button>
				)}
			</div>
		</div>
	);
}
