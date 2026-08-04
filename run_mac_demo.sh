#!/bin/bash
echo "========================================================"
echo "  Starting 3D Avatar Exhibition System (macOS / UE5)"
echo "========================================================"

# Run Local Gateway in background
cd gateway && npm start &
GATEWAY_PID=$!

# Run Operator Console
cd ../operator-console && npm run dev &
CONSOLE_PID=$!

echo "Gateway PID: $GATEWAY_PID"
echo "Console PID: $CONSOLE_PID"
echo "System ready! Launch Unreal Engine App on 75-inch Display."
echo "Operator Console available at: http://localhost:3000"

wait
