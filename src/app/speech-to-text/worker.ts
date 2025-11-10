import { pipeline, env } from "@huggingface/transformers";
import type { AutomaticSpeechRecognitionPipeline, ProgressInfo } from "@huggingface/transformers";

env.allowLocalModels = false;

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

class PipelineSingleton {
	static task = "automatic-speech-recognition" as const;
	static model = "Xenova/whisper-base";
	static instance: AutomaticSpeechRecognitionPipeline | null = null;

	static async getInstance(progressCallback?: (progressInfo: ProgressInfo) => void): Promise<AutomaticSpeechRecognitionPipeline> {
		if (this.instance === null) {
			const pipelineResult = await pipeline(this.task, this.model, {
				progress_callback: progressCallback,
			});
			this.instance = pipelineResult as AutomaticSpeechRecognitionPipeline;
		}
		return this.instance;
	}
}

self.addEventListener("message", async (event: MessageEvent<WorkerMessage>) => {
	try {
		if (event.data.type === "transcribe") {
			const transcriber = await PipelineSingleton.getInstance((progressInfo) => {
				const progress = typeof progressInfo === "object" && "progress" in progressInfo ? (progressInfo.progress as number) : 0;
				self.postMessage({
					status: "initiate",
					progress,
				} as WorkerResponse);
			});

			self.postMessage({
				status: "ready",
			} as WorkerResponse);

			const result = await transcriber(event.data.audio, {
				return_timestamps: false,
			});

			const output = result as { text: string };
			self.postMessage({
				status: "complete",
				text: output.text,
			} as WorkerResponse);
		}
	} catch (error) {
		self.postMessage({
			status: "error",
			error: error instanceof Error ? error.message : "Unknown error",
		} as WorkerResponse);
	}
});
