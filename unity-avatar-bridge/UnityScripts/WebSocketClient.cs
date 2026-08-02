using System;
using System.Text;
using System.Net.WebSockets;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

namespace AvatarRealtime
{
    [Serializable]
    public class GatewayMessage
    {
        public string type;
        public string state;
        public string text;
        public string audio; // PCM16 Base64
        public string mediaUrl;
    }

    public class WebSocketClient : MonoBehaviour
    {
        [SerializeField] private string gatewayUrl = "ws://localhost:8080";
        [SerializeField] private AvatarStateController avatarController;

        private ClientWebSocket webSocket;
        private CancellationTokenSource cancellationTokenSource;

        private async void Start()
        {
            await ConnectToGatewayAsync();
        }

        public async Task ConnectToGatewayAsync()
        {
            try
            {
                webSocket = new ClientWebSocket();
                cancellationTokenSource = new CancellationTokenSource();
                Uri serverUri = new Uri(gatewayUrl);
                
                Debug.Log($"[WebSocketClient] Connecting to Gateway: {gatewayUrl}");
                await webSocket.ConnectAsync(serverUri, cancellationTokenSource.Token);
                Debug.Log("[WebSocketClient] Connected successfully!");

                _ = ReceiveLoopAsync();
            }
            catch (Exception ex)
            {
                Debug.LogError($"[WebSocketClient] Connection failed: {ex.Message}");
            }
        }

        private async Task ReceiveLoopAsync()
        {
            byte[] buffer = new byte[8192];

            while (webSocket != null && webSocket.State == WebSocketState.Open)
            {
                try
                {
                    WebSocketReceiveResult result = await webSocket.ReceiveAsync(new ArraySegment<byte>(buffer), cancellationTokenSource.Token);

                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        await webSocket.CloseAsync(WebSocketCloseStatus.NormalClosure, "Closing", CancellationToken.None);
                        break;
                    }

                    string jsonMessage = Encoding.UTF8.GetString(buffer, 0, result.Count);
                    HandleGatewayMessage(jsonMessage);
                }
                catch (Exception ex)
                {
                    Debug.LogWarning($"[WebSocketClient] Receive error: {ex.Message}");
                    break;
                }
            }
        }

        private void HandleGatewayMessage(string json)
        {
            try
            {
                GatewayMessage msg = JsonUtility.FromJson<GatewayMessage>(json);
                if (msg == null) return;

                if (msg.type == "STATE_CHANGE" && avatarController != null)
                {
                    avatarController.OnStateChanged(msg.state);
                }

                if (msg.type == "AUDIO_DELTA" && !string.IsNullOrEmpty(msg.audio) && avatarController != null)
                {
                    byte[] pcmData = Convert.FromBase64String(msg.audio);
                    avatarController.EnqueueAudioData(pcmData);
                }

                if (msg.type == "TEXT_DELTA" && avatarController != null)
                {
                    avatarController.OnSubtitleReceived(msg.text);
                }
            }
            catch (Exception ex)
            {
                Debug.LogError($"[WebSocketClient] Error parsing message: {ex.Message}");
            }
        }

        private async void OnDestroy()
        {
            if (webSocket != null)
            {
                cancellationTokenSource?.Cancel();
                if (webSocket.State == WebSocketState.Open)
                {
                    await webSocket.CloseAsync(WebSocketCloseStatus.NormalClosure, "App closing", CancellationToken.None);
                }
                webSocket.Dispose();
            }
        }
    }
}
