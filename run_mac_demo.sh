#!/bin/bash
echo "========================================================"
echo "  Starting 3D Avatar Exhibition System (MacBook Air M4)"
echo "========================================================"

# Run Local Gateway in background
cd gateway && npm start &
GATEWAY_PID=$!

# Run Operator Console
cd ../operator-console && npm run dev &
CONSOLE_PID=$!

echo "Gateway PID: $GATEWAY_PID"
echo "Console PID: $CONSOLE_PID"
echo "System ready! Open Unity App on External Display."

wait
