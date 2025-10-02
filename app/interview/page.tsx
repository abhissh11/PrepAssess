"use client";
import React, { useState } from "react";
import VideoRecorder from "../components/VideoRecorder";

export default function InterviewPage() {
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-semibold mb-4">
        PrepAssess — Interview Room (Video Test)
      </h1>

      <VideoRecorder
        userId="testuser"
        filenamePrefix="prepassess"
        onUploadComplete={(url) => {
          setRecordingUrl(url);
          alert("Upload complete, URL saved.");
        }}
      />

      {recordingUrl && (
        <div className="mt-6">
          <h2 className="font-medium">Recorded video</h2>
          <video src={recordingUrl} controls className="w-full mt-2 rounded" />
        </div>
      )}
    </div>
  );
}
