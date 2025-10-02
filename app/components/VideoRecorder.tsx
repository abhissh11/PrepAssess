import React, { useEffect, useRef, useState } from "react";
import {
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
} from "firebase/storage";
import { storage } from "../lib/firebase";

type Props = {
  userId?: string | null;
  onUploadComplete?: (url: string, blob?: Blob) => void;
  filenamePrefix?: string;
};

export default function VideoRecorder({
  userId = "anon",
  onUploadComplete,
  filenamePrefix = "session",
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [chunks, setChunks] = useState<Blob[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      // cleanup
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startPreview = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = true;
        await videoRef.current.play();
      }
    } catch (e) {
      console.error("getUserMedia error", e);
      setError("Camera / microphone access denied or not available.");
    }
  };

  const startRecording = () => {
    if (!mediaStreamRef.current) {
      setError("No media stream available. Start preview first.");
      return;
    }
    setChunks([]);
    const options = {
      mimeType: "video/webm; codecs=vp9,opus",
    } as MediaRecorderOptions;
    const recorder = new MediaRecorder(mediaStreamRef.current, options);
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        setChunks((prev) => [...prev, ev.data]);
      }
    };
    recorder.onstop = handleStop;
    recorderRef.current = recorder;
    recorder.start(1000); // timeslice (optional)
    setRecording(true);
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleStop = async () => {
    const blob = new Blob(chunks, { type: "video/webm" });
    // upload to firebase storage
    try {
      const fileName = `${filenamePrefix}_${userId}_${Date.now()}.webm`;
      const sRef = storageRef(storage, `recordings/${userId}/${fileName}`);
      const uploadTask = uploadBytesResumable(sRef, blob);
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          // optionally handle progress
          // const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        },
        (err) => {
          console.error("Upload error", err);
          setError("Upload failed.");
        },
        async () => {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          onUploadComplete && onUploadComplete(url, blob);
        }
      );
    } catch (err) {
      console.error("upload exception", err);
      setError("Upload exception");
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <video ref={videoRef} className="w-full h-auto rounded bg-black" />
      </div>

      <div className="flex gap-2">
        <button
          className="px-4 py-2 bg-blue-600 text-white rounded"
          onClick={startPreview}
          disabled={!!mediaStreamRef.current}
        >
          Start Camera
        </button>

        {!recording ? (
          <button
            className="px-4 py-2 bg-red-600 text-white rounded"
            onClick={startRecording}
            disabled={!mediaStreamRef.current}
          >
            Start Recording
          </button>
        ) : (
          <button
            className="px-4 py-2 bg-yellow-600 text-black rounded"
            onClick={stopRecording}
          >
            Stop Recording
          </button>
        )}
      </div>

      {error && <div className="text-red-500">{error}</div>}
    </div>
  );
}
