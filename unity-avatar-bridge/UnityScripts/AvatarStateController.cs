using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AvatarRealtime
{
    public class AvatarStateController : MonoBehaviour
    {
        [Header("Audio Components")]
        [SerializeField] private AudioSource audioSource;

        [Header("UI Components")]
        [SerializeField] private Text subtitleText;
        [SerializeField] private Text statusBadgeText;

        [Header("Animation / Animator")]
        [SerializeField] private Animator avatarAnimator;

        private Queue<float[]> audioChunkQueue = new Queue<float[]>();
        private bool isPlayingAudio = false;

        private void Update()
        {
            ProcessAudioQueue();
        }

        public void OnStateChanged(string newState)
        {
            Debug.Log($"[AvatarStateController] Avatar State Updated: {newState}");

            if (statusBadgeText != null)
            {
                statusBadgeText.text = newState;
            }

            if (avatarAnimator != null)
            {
                avatarAnimator.SetTrigger(newState);
            }

            if (newState == "INTERRUPTED")
            {
                audioSource?.Stop();
                audioChunkQueue.Clear();
                isPlayingAudio = false;
            }
        }

        public void OnSubtitleReceived(string text)
        {
            if (subtitleText != null)
            {
                subtitleText.text = text;
            }
        }

        public void EnqueueAudioData(byte[] pcm16Bytes)
        {
            float[] floatSamples = ConvertPcm16ToFloat(pcm16Bytes);
            audioChunkQueue.Enqueue(floatSamples);
        }

        private void ProcessAudioQueue()
        {
            if (!isPlayingAudio && audioChunkQueue.Count > 0 && audioSource != null)
            {
                float[] samples = audioChunkQueue.Dequeue();
                AudioClip clip = AudioClip.Create("StreamingAudio", samples.Length, 1, 24000, false);
                clip.SetData(samples, 0);

                audioSource.clip = clip;
                audioSource.Play();
                isPlayingAudio = true;

                Invoke(nameof(ResetAudioPlaybackFlag), clip.length);
            }
        }

        private void ResetAudioPlaybackFlag()
        {
            isPlayingAudio = false;
        }

        private float[] ConvertPcm16ToFloat(byte[] pcm16)
        {
            int sampleCount = pcm16.Length / 2;
            float[] floats = new float[sampleCount];
            for (int i = 0; i < sampleCount; i++)
            {
                short sample = (short)(pcm16[i * 2] | (pcm16[i * 2 + 1] << 8));
                floats[i] = sample / 32768.0f;
            }
            return floats;
        }
    }
}
