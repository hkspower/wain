#!/bin/bash
cd "$(dirname "$0")/repo"; exec node node_modules/next/dist/bin/next dev -p 3031
