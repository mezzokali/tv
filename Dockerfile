# 使用官方 Node.js 18 Alpine 镜像
FROM node:18-alpine

# 设置工作目录
WORKDIR /app

# 安装必要的系统依赖 (编译 pg 原生模块需要)
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    git

# 复制 package.json
COPY package.json ./

# 安装生产依赖 (不需要 package-lock.json)
RUN npm install --omit=dev

# 复制项目文件
COPY . .

# 创建日志目录
RUN mkdir -p logs

# 设置环境变量
ENV NODE_ENV=production

# 默认启动命令（可被 docker-compose 覆盖）
CMD ["node", "demi_entry.js"]
